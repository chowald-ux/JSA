import { redirect } from 'next/navigation';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { providerAccounts, syncRuns } from '@/db/schema';
import { isAuthenticated } from '@/lib/auth';
import { env } from '@/lib/env';
import { PROVIDER_LIST, isConfigured, redirectUriFor } from '@/providers/registry';
import { syncProvider } from '@/providers/sync';
import type { ProviderId } from '@/providers/types';
import { emailConfigured } from '@/alerts/channels/email';
import { pushConfigured } from '@/alerts/channels/push';
import { Card, Button } from '../_components/ui';

export const dynamic = 'force-dynamic';

async function syncNow(formData: FormData) {
  'use server';
  const id = String(formData.get('provider')) as ProviderId;
  await syncProvider(id);
  redirect('/connections');
}

async function disconnect(formData: FormData) {
  'use server';
  const id = String(formData.get('provider'));
  await db.delete(providerAccounts).where(eq(providerAccounts.provider, id));
  redirect('/connections');
}

export default async function ConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  if (!(await isAuthenticated())) redirect('/login');
  const sp = await searchParams;

  const accounts = await db.select().from(providerAccounts);
  const byProvider = new Map(accounts.map((a) => [a.provider, a]));

  const runs = await db.select().from(syncRuns).orderBy(desc(syncRuns.startedAt)).limit(10);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold text-white">Connections</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Providers with an API sync automatically. Everything else comes in through Import.
        </p>
      </header>

      {sp.ok && (
        <div className="rounded border border-accent-good/30 bg-accent-good/10 px-4 py-3 text-sm text-accent-good">
          {sp.ok}
        </div>
      )}
      {sp.error && (
        <div className="rounded border border-accent-bad/30 bg-accent-bad/10 px-4 py-3 text-sm text-accent-bad">
          {sp.error}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {PROVIDER_LIST.map((p) => {
          const account = byProvider.get(p.id);
          const configured = isConfigured(p.id);
          return (
            <div key={p.id} className="rounded-lg border border-ink-line bg-ink-soft p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">{p.label}</h2>
                  <p className="mt-1 text-xs text-slate-500">{p.note}</p>
                </div>
                <StatusPill account={account} configured={configured} />
              </div>

              {!configured ? (
                <div className="mt-4 space-y-2 rounded border border-ink-line bg-ink p-3">
                  <p className="text-xs text-slate-400">
                    Set <code className="text-slate-300">{p.id.toUpperCase()}_CLIENT_ID</code> and{' '}
                    <code className="text-slate-300">{p.id.toUpperCase()}_CLIENT_SECRET</code> in your .env, then
                    restart.
                  </p>
                  <p className="text-xs text-slate-500">
                    Register this redirect URI with {p.label}:
                    <br />
                    <code className="mt-1 inline-block break-all text-slate-300">{redirectUriFor(p.id)}</code>
                  </p>
                </div>
              ) : account ? (
                <div className="mt-4 space-y-3">
                  <dl className="space-y-1 text-xs text-slate-500">
                    <div className="flex justify-between">
                      <dt>Last synced</dt>
                      <dd className="tnum text-slate-300">
                        {account.lastSyncedAt ? account.lastSyncedAt.toLocaleString() : 'never'}
                      </dd>
                    </div>
                    {account.lastError && <p className="text-accent-bad">{account.lastError}</p>}
                  </dl>
                  <div className="flex gap-2">
                    <form action={syncNow}>
                      <input type="hidden" name="provider" value={p.id} />
                      <Button variant="ghost">Sync now</Button>
                    </form>
                    <a
                      href={`/api/connect/${p.id}`}
                      className="rounded border border-ink-line px-3 py-1.5 text-sm text-slate-300 transition hover:border-slate-500 hover:text-white"
                    >
                      Reconnect
                    </a>
                    <form action={disconnect}>
                      <input type="hidden" name="provider" value={p.id} />
                      <Button variant="danger">Disconnect</Button>
                    </form>
                  </div>
                </div>
              ) : (
                <a
                  href={`/api/connect/${p.id}`}
                  className="mt-4 inline-block rounded bg-accent px-3 py-1.5 text-sm font-medium text-ink transition hover:bg-accent/90"
                >
                  Connect {p.label}
                </a>
              )}
            </div>
          );
        })}
      </div>

      <Card title="Import-only sources" subtitle="These have no personal-use API; use the Import page">
        <ul className="space-y-2 text-sm text-slate-400">
          <li>
            <span className="font-medium text-white">MacroFactor</span> - no public API. Export from More &rarr; Data
            Management &rarr; Data Export; the CSV bundle arrives by email.
          </li>
          <li>
            <span className="font-medium text-white">TrainingPeaks</span> - the Partners API is gated to approved
            commercial partners and is not granted for personal use. Export your workouts from the web app.
          </li>
          <li>
            <span className="font-medium text-white">Fit Records / FitNotes / Strong / Hevy</span> - export your set log
            as CSV.
          </li>
          <li>
            <span className="font-medium text-white">Bloodwork</span> - upload a CSV of results from your lab portal, or
            type one up.
          </li>
        </ul>
      </Card>

      <Card title="Alert delivery">
        <ul className="space-y-1 text-sm">
          <li className={emailConfigured() ? 'text-accent-good' : 'text-slate-500'}>
            Email digest: {emailConfigured() ? 'configured' : 'not configured (set SMTP_HOST and ALERT_EMAIL_TO)'}
          </li>
          <li className={pushConfigured() ? 'text-accent-good' : 'text-slate-500'}>
            Push: {pushConfigured() ? 'configured' : 'not configured (set PUSH_PROVIDER and its topic or keys)'}
          </li>
          <li className="text-slate-500">
            Digest sends at {String(env.digestHour).padStart(2, '0')}:00 {env.timezone}
          </li>
        </ul>
      </Card>

      {runs.length > 0 && (
        <Card title="Recent syncs">
          <table className="w-full text-sm">
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="border-t border-ink-line first:border-0">
                  <td className="py-2 text-slate-300">{r.provider}</td>
                  <td className="tnum py-2 text-slate-500">{r.startedAt.toLocaleString()}</td>
                  <td className="py-2">
                    <span className={r.status === 'error' ? 'text-accent-bad' : 'text-accent-good'}>{r.status}</span>
                  </td>
                  <td className="tnum py-2 text-right text-slate-400">{r.pointsWritten} pts</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function StatusPill({
  account,
  configured,
}: {
  account: typeof providerAccounts.$inferSelect | undefined;
  configured: boolean;
}) {
  if (!configured) return <span className="rounded bg-slate-700/40 px-2 py-0.5 text-[11px] text-slate-400">Not set up</span>;
  if (!account) return <span className="rounded bg-slate-700/40 px-2 py-0.5 text-[11px] text-slate-400">Not connected</span>;
  if (account.status === 'needs_reauth')
    return <span className="rounded bg-accent-bad/15 px-2 py-0.5 text-[11px] text-accent-bad">Needs reconnect</span>;
  return <span className="rounded bg-accent-good/15 px-2 py-0.5 text-[11px] text-accent-good">Connected</span>;
}
