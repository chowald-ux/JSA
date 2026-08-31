import { redirect } from 'next/navigation';
import { desc, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { alertEvents, alertRules } from '@/db/schema';
import { isAuthenticated } from '@/lib/auth';
import { env } from '@/lib/env';
import { evaluateAll, runDailyDigest } from '@/alerts/evaluate';
import { METRICS, describeMetric } from '@/metrics/catalog';
import { Card, Button, Empty, SeverityBadge, inputClass } from '../_components/ui';

export const dynamic = 'force-dynamic';

async function runNow() {
  'use server';
  const fired = await evaluateAll();
  redirect(`/alerts?ok=${encodeURIComponent(`Evaluated all rules. ${fired.length} fired.`)}`);
}

async function sendTestDigest() {
  'use server';
  const { sent, errors } = await runDailyDigest();
  const msg =
    errors.length > 0
      ? `Delivery errors: ${errors.join('; ')}`
      : `Digest sent via ${sent.join(', ') || 'nothing - no channel is configured'}.`;
  redirect(`/alerts?${errors.length > 0 ? 'error' : 'ok'}=${encodeURIComponent(msg)}`);
}

async function toggleRule(formData: FormData) {
  'use server';
  const id = String(formData.get('id'));
  const active = formData.get('active') === 'true';
  await db.update(alertRules).set({ isActive: !active }).where(eq(alertRules.id, id));
  redirect('/alerts');
}

async function deleteRule(formData: FormData) {
  'use server';
  await db.delete(alertRules).where(eq(alertRules.id, String(formData.get('id'))));
  redirect('/alerts');
}

async function acknowledgeAll() {
  'use server';
  await db.update(alertEvents).set({ acknowledgedAt: new Date() }).where(isNull(alertEvents.acknowledgedAt));
  redirect('/alerts');
}

async function addRule(formData: FormData) {
  'use server';
  const name = String(formData.get('name') ?? '').trim();
  const metricKey = String(formData.get('metricKey'));
  const comparator = String(formData.get('comparator'));
  const value = Number(formData.get('value'));
  const window = String(formData.get('window') ?? 'day');
  const severity = String(formData.get('severity') ?? 'warn');
  const channels = formData.getAll('channels').map(String);

  if (!name) redirect(`/alerts?error=${encodeURIComponent('Give the rule a name.')}`);
  if (!Number.isFinite(value)) redirect(`/alerts?error=${encodeURIComponent('Enter a numeric threshold.')}`);

  await db.insert(alertRules).values({
    name,
    kind: 'threshold',
    metricKey,
    config: { comparator, value, window },
    severity,
    channels: channels.length > 0 ? channels : ['digest'],
  });
  redirect(`/alerts?ok=${encodeURIComponent('Rule added.')}`);
}

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  if (!(await isAuthenticated())) redirect('/login');
  const sp = await searchParams;

  const rules = await db.select().from(alertRules).orderBy(desc(alertRules.createdAt));
  const events = await db.select().from(alertEvents).orderBy(desc(alertEvents.firedAt)).limit(25);

  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Alerts</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Rules run hourly with each sync. The digest goes out at{' '}
            {String(env.digestHour).padStart(2, '0')}:00 {env.timezone}.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <form action={runNow}>
            <Button variant="ghost">Run rules now</Button>
          </form>
          <form action={sendTestDigest}>
            <Button variant="ghost">Send test digest</Button>
          </form>
        </div>
      </header>

      {sp.ok && <div className="rounded border border-accent-good/30 bg-accent-good/10 px-4 py-3 text-sm text-accent-good">{sp.ok}</div>}
      {sp.error && <div className="rounded border border-accent-bad/30 bg-accent-bad/10 px-4 py-3 text-sm text-accent-bad">{sp.error}</div>}

      <Card title="Add a threshold rule" subtitle="For trend and streak rules, edit the config directly in the database">
        <form action={addRule} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="name" className="mb-1 block text-xs font-medium text-slate-400">Name</label>
              <input id="name" name="name" required className={inputClass} placeholder="Protein under target" />
            </div>
            <div>
              <label htmlFor="metricKey" className="mb-1 block text-xs font-medium text-slate-400">Metric</label>
              <select id="metricKey" name="metricKey" className={inputClass}>
                {METRICS.map((m) => (
                  <option key={m.key} value={m.key}>{m.label} ({m.unit || 'no unit'})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label htmlFor="comparator" className="mb-1 block text-xs font-medium text-slate-400">Fire when</label>
              <select id="comparator" name="comparator" className={inputClass}>
                <option value="at_least">Below</option>
                <option value="at_most">Above</option>
              </select>
            </div>
            <div>
              <label htmlFor="value" className="mb-1 block text-xs font-medium text-slate-400">Threshold</label>
              <input id="value" name="value" type="number" step="any" required className={inputClass} />
            </div>
            <div>
              <label htmlFor="window" className="mb-1 block text-xs font-medium text-slate-400">Window</label>
              <select id="window" name="window" className={inputClass}>
                <option value="day">Today</option>
                <option value="rolling_7">7-day avg</option>
                <option value="rolling_28">28-day avg</option>
              </select>
            </div>
            <div>
              <label htmlFor="severity" className="mb-1 block text-xs font-medium text-slate-400">Severity</label>
              <select id="severity" name="severity" className={inputClass} defaultValue="warn">
                <option value="info">Info</option>
                <option value="warn">Warn</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <fieldset>
            <legend className="mb-1 text-xs font-medium text-slate-400">Deliver to</legend>
            <div className="flex gap-4 text-sm text-slate-300">
              {['digest', 'email', 'push'].map((c) => (
                <label key={c} className="flex items-center gap-2">
                  <input type="checkbox" name="channels" value={c} defaultChecked={c === 'digest'} className="accent-accent" />
                  {c}
                </label>
              ))}
            </div>
          </fieldset>
          <Button type="submit">Add rule</Button>
        </form>
      </Card>

      <Card title="Rules">
        {rules.length === 0 ? (
          <Empty>No rules configured.</Empty>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {rules.map((r) => (
                <tr key={r.id} className="border-t border-ink-line first:border-0">
                  <td className="py-2">
                    <span className={r.isActive ? 'text-white' : 'text-slate-600 line-through'}>{r.name}</span>
                    <span className="ml-2 text-xs text-slate-500">{r.kind}</span>
                  </td>
                  <td className="py-2 text-xs text-slate-500">
                    {r.metricKey ? describeMetric(r.metricKey).label : '--'}
                  </td>
                  <td className="py-2"><SeverityBadge severity={r.severity} /></td>
                  <td className="py-2 text-xs text-slate-500">{(r.channels ?? []).join(', ')}</td>
                  <td className="py-2 text-right">
                    <div className="flex justify-end gap-3">
                      <form action={toggleRule}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="active" value={String(r.isActive)} />
                        <button className="text-xs text-slate-500 transition hover:text-white">
                          {r.isActive ? 'Disable' : 'Enable'}
                        </button>
                      </form>
                      <form action={deleteRule}>
                        <input type="hidden" name="id" value={r.id} />
                        <button className="text-xs text-slate-600 transition hover:text-accent-bad">Delete</button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="History">
        <div className="mb-3 flex justify-end">
          <form action={acknowledgeAll}>
            <Button variant="ghost">Acknowledge all</Button>
          </form>
        </div>
        {events.length === 0 ? (
          <Empty>Nothing has fired yet.</Empty>
        ) : (
          <ul className="space-y-2">
            {events.map((e) => (
              <li key={e.id} className={`rounded border border-ink-line px-3 py-2 ${e.acknowledgedAt ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-2">
                  <SeverityBadge severity={e.severity} />
                  <span className="text-sm font-medium text-white">{e.title}</span>
                  <span className="tnum ml-auto text-xs text-slate-500">{e.firedAt.toLocaleString()}</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{e.body}</p>
                {e.deliveryError && <p className="mt-1 text-xs text-accent-bad">Delivery failed: {e.deliveryError}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
