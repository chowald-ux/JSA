import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { env } from '@/lib/env';
import { isAuthenticated } from '@/lib/auth';
import { getProvider, redirectUriFor } from '@/providers/registry';
import { persistTokens, syncProvider } from '@/providers/sync';
import type { ProviderId } from '@/providers/types';

/** OAuth redirect target: verify state, swap the code, store tokens, sync once. */
export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });

  const { provider: id } = await params;
  const provider = getProvider(id);
  const back = (msg: string, ok = false) =>
    NextResponse.redirect(`${env.appUrl}/connections?${ok ? 'ok' : 'error'}=${encodeURIComponent(msg)}`);

  if (!provider) return back(`Unknown provider: ${id}`);

  const url = new URL(req.url);
  const error = url.searchParams.get('error');
  if (error) return back(`${provider.label} declined the connection: ${error}`);

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code) return back('No authorisation code came back.');

  const store = await cookies();
  const expected = store.get(`oauth_state_${id}`)?.value;
  if (!expected || expected !== state) {
    return back('State mismatch - the connection attempt could not be verified. Please try again.');
  }
  store.delete(`oauth_state_${id}`);

  try {
    const tokens = await provider.exchangeCode(code, redirectUriFor(id as ProviderId));
    await persistTokens(id as ProviderId, tokens);
    // Pull straight away so the dashboard has something the moment you land.
    const result = await syncProvider(id as ProviderId);
    return back(
      result.status === 'ok'
        ? `${provider.label} connected - ${result.pointsWritten} data points imported.`
        : `${provider.label} connected, but the first sync reported: ${result.message}`,
      result.status === 'ok',
    );
  } catch (err) {
    return back(`Could not complete the ${provider.label} connection: ${err instanceof Error ? err.message : String(err)}`);
  }
}
