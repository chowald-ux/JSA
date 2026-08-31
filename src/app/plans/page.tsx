import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { goals, plans } from '@/db/schema';
import { isAuthenticated } from '@/lib/auth';
import { env } from '@/lib/env';
import { METRICS, describeMetric } from '@/metrics/catalog';
import { addDays, aggregateOver, today } from '@/metrics/query';
import { Card, Button, Empty, inputClass } from '../_components/ui';

export const dynamic = 'force-dynamic';

const UPLOAD_DIR = process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

async function uploadPlan(formData: FormData) {
  'use server';
  const title = String(formData.get('title') ?? '').trim();
  const kind = String(formData.get('kind') ?? 'workout');
  const notes = String(formData.get('notes') ?? '').trim();
  const startsOn = String(formData.get('startsOn') ?? '') || null;
  const endsOn = String(formData.get('endsOn') ?? '') || null;
  const file = formData.get('file');

  if (!title) redirect(`/plans?error=${encodeURIComponent('Give the plan a title.')}`);

  let fileName: string | null = null;
  let filePath: string | null = null;
  let fileMime: string | null = null;

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_UPLOAD_BYTES) {
      redirect(`/plans?error=${encodeURIComponent('That file is over the 10 MB limit.')}`);
    }
    await mkdir(UPLOAD_DIR, { recursive: true });
    // Store under a generated name: the original filename is untrusted input
    // and must never become part of a filesystem path.
    const ext = (file.name.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? '').toLowerCase();
    const stored = `${randomUUID()}${ext}`;
    await writeFile(join(UPLOAD_DIR, stored), Buffer.from(await file.arrayBuffer()));
    fileName = file.name;
    filePath = stored;
    fileMime = file.type || null;
  }

  await db.insert(plans).values({ kind, title, notes: notes || null, startsOn, endsOn, fileName, filePath, fileMime });
  redirect(`/plans?ok=${encodeURIComponent(`Saved "${title}".`)}`);
}

async function addGoal(formData: FormData) {
  'use server';
  const metricKey = String(formData.get('metricKey'));
  const comparator = String(formData.get('comparator'));
  const label = String(formData.get('label') ?? '').trim();
  const window = String(formData.get('window') ?? 'day');
  const target = formData.get('target') ? Number(formData.get('target')) : null;
  const targetLow = formData.get('targetLow') ? Number(formData.get('targetLow')) : null;
  const targetHigh = formData.get('targetHigh') ? Number(formData.get('targetHigh')) : null;

  if (comparator === 'range' && targetLow === null && targetHigh === null) {
    redirect(`/plans?error=${encodeURIComponent('A range goal needs a low or a high bound.')}`);
  }
  if (comparator !== 'range' && target === null) {
    redirect(`/plans?error=${encodeURIComponent('Enter a target value.')}`);
  }

  const m = describeMetric(metricKey);
  await db.insert(goals).values({
    metricKey,
    label: label || null,
    comparator,
    target: target != null ? String(target) : null,
    targetLow: targetLow != null ? String(targetLow) : null,
    targetHigh: targetHigh != null ? String(targetHigh) : null,
    unit: m.unit,
    window,
    aggregate: window === 'day' ? m.dailyAggregate : 'avg',
  });
  redirect(`/plans?ok=${encodeURIComponent('Goal added. It will be checked on every alert run.')}`);
}

async function deleteGoal(formData: FormData) {
  'use server';
  await db.delete(goals).where(eq(goals.id, String(formData.get('id'))));
  redirect('/plans');
}

async function deletePlan(formData: FormData) {
  'use server';
  await db.delete(plans).where(eq(plans.id, String(formData.get('id'))));
  redirect('/plans');
}

export default async function PlansPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  if (!(await isAuthenticated())) redirect('/login');
  const sp = await searchParams;

  const day = today(env.timezone);
  const allPlans = await db.select().from(plans).orderBy(desc(plans.createdAt));
  const allGoals = await db.select().from(goals).orderBy(desc(goals.createdAt));

  // Show each goal against where you actually are right now.
  const goalProgress = await Promise.all(
    allGoals.map(async (g) => {
      const from = g.window === 'rolling_7' ? addDays(day, -6) : g.window === 'rolling_28' ? addDays(day, -27) : day;
      const actual = await aggregateOver(g.metricKey, from, day, g.aggregate as 'sum' | 'avg' | 'latest');
      return { goal: g, actual };
    }),
  );

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold text-white">Plans &amp; goals</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Upload the plan document for reference; set goals as numbers so alerts can actually check them.
        </p>
      </header>

      {sp.ok && <div className="rounded border border-accent-good/30 bg-accent-good/10 px-4 py-3 text-sm text-accent-good">{sp.ok}</div>}
      {sp.error && <div className="rounded border border-accent-bad/30 bg-accent-bad/10 px-4 py-3 text-sm text-accent-bad">{sp.error}</div>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Upload a plan" subtitle="Training block, diet plan, supplement protocol - PDF, CSV, image, anything">
          <form action={uploadPlan} className="space-y-3">
            <div>
              <label htmlFor="title" className="mb-1 block text-xs font-medium text-slate-400">Title</label>
              <input id="title" name="title" required className={inputClass} placeholder="Winter base block" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="kind" className="mb-1 block text-xs font-medium text-slate-400">Type</label>
                <select id="kind" name="kind" className={inputClass}>
                  <option value="workout">Workout plan</option>
                  <option value="diet">Diet plan</option>
                  <option value="supplement">Supplement protocol</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="file" className="mb-1 block text-xs font-medium text-slate-400">File (optional)</label>
                <input id="file" name="file" type="file" className={inputClass} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="startsOn" className="mb-1 block text-xs font-medium text-slate-400">Starts</label>
                <input id="startsOn" name="startsOn" type="date" className={inputClass} />
              </div>
              <div>
                <label htmlFor="endsOn" className="mb-1 block text-xs font-medium text-slate-400">Ends</label>
                <input id="endsOn" name="endsOn" type="date" className={inputClass} />
              </div>
            </div>
            <div>
              <label htmlFor="notes" className="mb-1 block text-xs font-medium text-slate-400">Notes</label>
              <input id="notes" name="notes" className={inputClass} placeholder="4 days lifting, 2 easy runs" />
            </div>
            <Button type="submit">Save plan</Button>
          </form>
        </Card>

        <Card title="Add a goal" subtitle="Checked on every alert run and shown in the daily digest">
          <form action={addGoal} className="space-y-3">
            <div>
              <label htmlFor="metricKey" className="mb-1 block text-xs font-medium text-slate-400">Metric</label>
              <select id="metricKey" name="metricKey" className={inputClass}>
                {METRICS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label} ({m.unit || 'no unit'})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="comparator" className="mb-1 block text-xs font-medium text-slate-400">Rule</label>
                <select id="comparator" name="comparator" className={inputClass}>
                  <option value="at_least">At least</option>
                  <option value="at_most">At most</option>
                  <option value="range">Between</option>
                </select>
              </div>
              <div>
                <label htmlFor="window" className="mb-1 block text-xs font-medium text-slate-400">Over</label>
                <select id="window" name="window" className={inputClass}>
                  <option value="day">Each day</option>
                  <option value="rolling_7">7-day average</option>
                  <option value="rolling_28">28-day average</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="target" className="mb-1 block text-xs font-medium text-slate-400">Target</label>
                <input id="target" name="target" type="number" step="any" className={inputClass} placeholder="180" />
              </div>
              <div>
                <label htmlFor="targetLow" className="mb-1 block text-xs font-medium text-slate-400">Low</label>
                <input id="targetLow" name="targetLow" type="number" step="any" className={inputClass} />
              </div>
              <div>
                <label htmlFor="targetHigh" className="mb-1 block text-xs font-medium text-slate-400">High</label>
                <input id="targetHigh" name="targetHigh" type="number" step="any" className={inputClass} />
              </div>
            </div>
            <div>
              <label htmlFor="label" className="mb-1 block text-xs font-medium text-slate-400">Label (optional)</label>
              <input id="label" name="label" className={inputClass} placeholder="Hit protein target" />
            </div>
            <Button type="submit">Add goal</Button>
          </form>
        </Card>
      </div>

      <Card title="Goals">
        {goalProgress.length === 0 ? (
          <Empty>No goals yet.</Empty>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="pb-2 font-medium">Goal</th>
                <th className="pb-2 font-medium">Window</th>
                <th className="pb-2 text-right font-medium">Target</th>
                <th className="pb-2 text-right font-medium">Actual</th>
                <th className="pb-2" />
              </tr>
            </thead>
            <tbody>
              {goalProgress.map(({ goal: g, actual }) => {
                const m = describeMetric(g.metricKey);
                const target = g.target != null ? Number(g.target) : null;
                const low = g.targetLow != null ? Number(g.targetLow) : null;
                const high = g.targetHigh != null ? Number(g.targetHigh) : null;

                const met =
                  actual === null
                    ? null
                    : g.comparator === 'at_least'
                      ? target !== null && actual >= target
                      : g.comparator === 'at_most'
                        ? target !== null && actual <= target
                        : (low === null || actual >= low) && (high === null || actual <= high);

                return (
                  <tr key={g.id} className="border-t border-ink-line">
                    <td className="py-2 text-white">{g.label ?? m.label}</td>
                    <td className="py-2 text-slate-500">
                      {g.window === 'day' ? 'Daily' : g.window === 'rolling_7' ? '7-day avg' : '28-day avg'}
                    </td>
                    <td className="tnum py-2 text-right text-slate-400">
                      {g.comparator === 'range'
                        ? `${low ?? '--'} - ${high ?? '--'}`
                        : `${g.comparator === 'at_least' ? '≥' : '≤'} ${target}`}{' '}
                      {m.unit}
                    </td>
                    <td className={`tnum py-2 text-right ${met === null ? 'text-slate-600' : met ? 'text-accent-good' : 'text-accent-bad'}`}>
                      {actual !== null ? actual.toFixed(m.precision) : 'no data'}
                    </td>
                    <td className="py-2 pl-4 text-right">
                      <form action={deleteGoal}>
                        <input type="hidden" name="id" value={g.id} />
                        <button className="text-xs text-slate-600 transition hover:text-accent-bad">Remove</button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="Plans">
        {allPlans.length === 0 ? (
          <Empty>No plans uploaded.</Empty>
        ) : (
          <ul className="space-y-2">
            {allPlans.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-4 rounded border border-ink-line bg-ink px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">{p.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {p.kind}
                    {p.startsOn && ` · ${p.startsOn}${p.endsOn ? ` to ${p.endsOn}` : ''}`}
                    {p.fileName && ` · ${p.fileName}`}
                  </p>
                  {p.notes && <p className="mt-1 text-xs text-slate-400">{p.notes}</p>}
                </div>
                <form action={deletePlan}>
                  <input type="hidden" name="id" value={p.id} />
                  <button className="shrink-0 text-xs text-slate-600 transition hover:text-accent-bad">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
