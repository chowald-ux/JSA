import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { isAuthenticated } from '@/lib/auth';
import { getProvider, redirectUriFor } from '@/providers/registry';
import type { ProviderId } from '@/providers/types';

/** Start the OAuth dance: mint a state value, stash it, and redirect out. */
export async function GET(_req: Request, { params }: { params: Promise<{ provider: string }> }) {
  if (!(await isAuthenticated())) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });

  const { provider: id } = await params;
  const provider = getProvider(id);
  if (!provider) return NextResponse.json({ error: `Unknown provider: ${id}` }, { status: 404 });

  // CSRF: the state is echoed back by the provider and must match the cookie.
  const state = randomBytes(16).toString('base64url');
  const store = await cookies();
  store.set(`oauth_state_${id}`, state, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 600,
    path: '/',
  });

  try {
    return NextResponse.redirect(provider.authorizeUrl(state, redirectUriFor(id as ProviderId)));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.redirect(
      `${new URL('/connections', process.env.APP_URL ?? 'http://localhost:3000')}?error=${encodeURIComponent(message)}`,
    );
  }
}
