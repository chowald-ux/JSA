import { redirect } from 'next/navigation';
import { isAuthenticated } from '@/lib/auth';
import { env } from '@/lib/env';
import { PRACTICE_KINDS } from '@/metrics/catalog';
import { logPractice, recentPractices, deletePractice } from '@/metrics/practices';
import { addDays, today } from '@/metrics/query';
import { writePoints } from '@/metrics/write';
import { Card, Button, Empty, inputClass } from '../_components/ui';

export const dynamic = 'force-dynamic';

async function submitPractice(formData: FormData) {
  'use server';
  const kind = String(formData.get('kind'));
  const duration = Number(formData.get('duration'));
  const when = String(formData.get('when') ?? '');
  const notes = String(formData.get('notes') ?? '').trim();

  try {
    await logPractice({
      kind,
      durationMin: duration,
      // datetime-local has no zone; treat it as wall-clock in the app timezone.
      occurredAt: when ? new Date(when) : new Date(),
      notes: notes || undefined,
    });
    redirect(`/log?ok=${encodeURIComponent(`Logged ${duration} min of ${kind.replace('_', ' ')}.`)}`);
  } catch (err) {
    if (err && typeof err === 'object' && 'digest' in err && String((err as { digest?: string }).digest).startsWith('NEXT_REDIRECT')) throw err;
    redirect(`/log?error=${encodeURIComponent(err instanceof Error ? err.message : String(err))}`);
  }
}

async function submitWeight(formData: FormData) {
  'use server';
  const weight = Number(formData.get('weight'));
  const when = String(formData.get('when') ?? '');
  if (!Number.isFinite(weight) || weight <= 0) {
    redirect(`/log?error=${encodeURIComponent('Enter a valid weight.')}`);
  }
  const occurredAt = when ? new Date(when) : new Date();
  await writePoints(
    [{ metricKey: 'body.weight', occurredAt, value: weight, source: 'manual' }],
    env.timezone,
  );
  redirect(`/log?ok=${encodeURIComponent(`Logged ${weight} lb.`)}`);
}

async function removePractice(formData: FormData) {
  'use server';
  await deletePractice(String(formData.get('id')));
  redirect('/log');
}

export default async function LogPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  if (!(await isAuthenticated())) redirect('/login');
  const sp = await searchParams;

  const day = today(env.timezone);
  const recent = await recentPractices(undefined, addDays(day, -30), 30);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold text-white">Log</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Anything without an app behind it: meditation, red light, sauna, cold, or a manual weigh-in.
        </p>
      </header>

      {sp.ok && (
        <div className="rounded border border-accent-good/30 bg-accent-good/10 px-4 py-3 text-sm text-accent-good">{sp.ok}</div>
      )}
      {sp.error && (
        <div className="rounded border border-accent-bad/30 bg-accent-bad/10 px-4 py-3 text-sm text-accent-bad">{sp.error}</div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Log a session">
          <form action={submitPractice} className="space-y-3">
            <div>
              <label htmlFor="kind" className="mb-1 block text-xs font-medium text-slate-400">Practice</label>
              <select id="kind" name="kind" className={inputClass}>
                {PRACTICE_KINDS.map((p) => (
                  <option key={p.kind} value={p.kind}>{p.label}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="duration" className="mb-1 block text-xs font-medium text-slate-400">Minutes</label>
                <input id="duration" name="duration" type="number" min="1" step="1" required className={inputClass} placeholder="20" />
              </div>
              <div>
                <label htmlFor="when" className="mb-1 block text-xs font-medium text-slate-400">When</label>
                <input id="when" name="when" type="datetime-local" className={inputClass} />
              </div>
            </div>
            <div>
              <label htmlFor="notes" className="mb-1 block text-xs font-medium text-slate-400">Notes (optional)</label>
              <input id="notes" name="notes" type="text" className={inputClass} placeholder="Full-body panel at 12 in" />
            </div>
            <Button type="submit">Log session</Button>
          </form>
        </Card>

        <Card title="Manual weigh-in" subtitle="Only needed when the scale did not sync">
          <form action={submitWeight} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="weight" className="mb-1 block text-xs font-medium text-slate-400">Weight (lb)</label>
                <input id="weight" name="weight" type="number" step="0.1" min="1" required className={inputClass} placeholder="182.4" />
              </div>
              <div>
                <label htmlFor="weight-when" className="mb-1 block text-xs font-medium text-slate-400">When</label>
                <input id="weight-when" name="when" type="datetime-local" className={inputClass} />
              </div>
            </div>
            <Button type="submit">Log weight</Button>
          </form>
        </Card>
      </div>

      <Card title="Last 30 days">
        {recent.length === 0 ? (
          <Empty>Nothing logged yet.</Empty>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {recent.map((r) => (
                <tr key={r.id} className="border-t border-ink-line first:border-0">
                  <td className="tnum py-2 text-slate-500">{r.day}</td>
                  <td className="py-2 capitalize text-white">{r.kind.replace('_', ' ')}</td>
                  <td className="tnum py-2 text-right text-slate-300">{Number(r.durationMin).toFixed(0)} min</td>
                  <td className="max-w-[14rem] truncate py-2 pl-4 text-xs text-slate-500">{r.notes}</td>
                  <td className="py-2 pl-4 text-right">
                    <form action={removePractice}>
                      <input type="hidden" name="id" value={r.id} />
                      <button className="text-xs text-slate-600 transition hover:text-accent-bad">Remove</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
