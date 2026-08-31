import { redirect } from 'next/navigation';
import { and, desc, eq, gte, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { alertEvents, workouts } from '@/db/schema';
import { env } from '@/lib/env';
import { isAuthenticated } from '@/lib/auth';
import { describeMetric, type MetricGroup } from '@/metrics/catalog';
import { activeMetricKeys, addDays, aggregateOver, dailySeries, today } from '@/metrics/query';
import { Card, Empty, MetricTile, SeverityBadge } from './_components/ui';

export const dynamic = 'force-dynamic';

const GROUP_ORDER: MetricGroup[] = ['recovery', 'sleep', 'body', 'activity', 'nutrition', 'practice', 'labs'];
const GROUP_LABEL: Record<MetricGroup, string> = {
  recovery: 'Recovery',
  sleep: 'Sleep',
  body: 'Body',
  activity: 'Activity',
  nutrition: 'Nutrition',
  practice: 'Practice',
  labs: 'Labs',
};

export default async function DashboardPage() {
  if (!(await isAuthenticated())) redirect('/login');

  const day = today(env.timezone);
  const from14 = addDays(day, -13);

  const keys = await activeMetricKeys(from14);

  // Load each active metric's recent series once and derive today's value, the
  // 7-day average and the sparkline from it, rather than three queries apiece.
  const tiles = await Promise.all(
    keys.map(async (key) => {
      const series = await dailySeries(key, from14, day);
      const todayValue = series.find((s) => s.day === day)?.value ?? null;
      const avg7 = await aggregateOver(key, addDays(day, -6), day, 'avg');
      return { key, todayValue, avg7, series: series.map((s) => s.value), group: describeMetric(key).group };
    }),
  );

  const byGroup = new Map<MetricGroup, typeof tiles>();
  for (const t of tiles) {
    const list = byGroup.get(t.group);
    if (list) list.push(t);
    else byGroup.set(t.group, [t]);
  }

  const openAlerts = await db
    .select()
    .from(alertEvents)
    .where(and(gte(alertEvents.day, addDays(day, -7)), isNull(alertEvents.acknowledgedAt)))
    .orderBy(desc(alertEvents.firedAt))
    .limit(10);

  const recentWorkouts = await db
    .select()
    .from(workouts)
    .where(and(gte(workouts.day, addDays(day, -7)), eq(workouts.isPlanned, false)))
    .orderBy(desc(workouts.startedAt))
    .limit(8);

  return (
    <div className="space-y-8">
      <header className="flex items-baseline justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white">Today</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {day} &middot; {env.timezone}
          </p>
        </div>
      </header>

      {openAlerts.length > 0 && (
        <Card title="Needs attention" subtitle="Open findings from the last 7 days">
          <ul className="space-y-2">
            {openAlerts.map((a) => (
              <li key={a.id} className="flex gap-3 rounded border border-ink-line bg-ink px-3 py-2">
                <SeverityBadge severity={a.severity} />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">{a.title}</p>
                  <p className="mt-0.5 text-xs text-slate-400">{a.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {tiles.length === 0 ? (
        <Card>
          <Empty>
            No data yet. Connect a provider on the Connections page, or upload an export on the Import page.
          </Empty>
        </Card>
      ) : (
        GROUP_ORDER.filter((g) => byGroup.has(g)).map((group) => (
          <section key={group}>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
              {GROUP_LABEL[group]}
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {(byGroup.get(group) ?? [])
                .sort((a, b) => describeMetric(a.key).label.localeCompare(describeMetric(b.key).label))
                .map((t) => (
                  <MetricTile
                    key={t.key}
                    metricKey={t.key}
                    value={t.todayValue}
                    avg7={t.avg7}
                    series={t.series}
                  />
                ))}
            </div>
          </section>
        ))
      )}

      {recentWorkouts.length > 0 && (
        <Card title="Recent training" subtitle="Last 7 days">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-slate-500">
                <th className="pb-2 font-medium">Day</th>
                <th className="pb-2 font-medium">Session</th>
                <th className="pb-2 text-right font-medium">Time</th>
                <th className="pb-2 text-right font-medium">Distance</th>
                <th className="pb-2 text-right font-medium">Load</th>
              </tr>
            </thead>
            <tbody>
              {recentWorkouts.map((w) => (
                <tr key={w.id} className="border-t border-ink-line">
                  <td className="tnum py-2 text-slate-400">{w.day}</td>
                  <td className="py-2 text-white">
                    {w.name ?? w.kind}
                    <span className="ml-2 text-xs text-slate-500">{w.source}</span>
                  </td>
                  <td className="tnum py-2 text-right text-slate-300">
                    {w.durationSec ? `${Math.round(w.durationSec / 60)}m` : '--'}
                  </td>
                  <td className="tnum py-2 text-right text-slate-300">
                    {w.distanceM ? `${(Number(w.distanceM) * 0.000621371192).toFixed(2)} mi` : '--'}
                  </td>
                  <td className="tnum py-2 text-right text-slate-300">
                    {w.load ? Number(w.load).toFixed(0) : '--'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
