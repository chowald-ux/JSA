import { and, avg, desc, eq, gte, lte, max, min, sql, sum } from 'drizzle-orm';
import { db } from '@/db';
import { metricPoints } from '@/db/schema';
import { describeMetric } from './catalog';
import { collapse, type Aggregate, type DailyValue } from './pure';

export { addDays, today, mean, linearTrendPerDay, type Aggregate, type DailyValue } from './pure';

/**
 * Collapse a metric to one value per day over a date range.
 *
 * The aggregate defaults to the catalog's dailyAggregate, which is what makes
 * "steps" take the max of a day's repeated cumulative reports while "protein"
 * sums each meal.
 */
export async function dailySeries(
  metricKey: string,
  fromDay: string,
  toDay: string,
  aggregate?: Aggregate,
): Promise<DailyValue[]> {
  const agg = aggregate ?? describeMetric(metricKey).dailyAggregate;

  const valueExpr =
    agg === 'sum'
      ? sum(metricPoints.value)
      : agg === 'avg'
        ? avg(metricPoints.value)
        : agg === 'min'
          ? min(metricPoints.value)
          : agg === 'max'
            ? max(metricPoints.value)
            : agg === 'count'
              ? sql<string>`count(*)`
              : // 'latest': the value at the greatest occurredAt within the day.
                sql<string>`(array_agg(${metricPoints.value} ORDER BY ${metricPoints.occurredAt} DESC))[1]`;

  const rows = await db
    .select({ day: metricPoints.day, value: valueExpr })
    .from(metricPoints)
    .where(and(eq(metricPoints.metricKey, metricKey), gte(metricPoints.day, fromDay), lte(metricPoints.day, toDay)))
    .groupBy(metricPoints.day)
    .orderBy(metricPoints.day);

  return rows
    .map((r) => ({ day: String(r.day), value: Number(r.value) }))
    .filter((r) => Number.isFinite(r.value));
}

/**
 * One number for a metric over a window.
 *
 * `window` is applied first (which days count), then `aggregate` collapses
 * those days. For 'day' windows the two are the same operation; for rolling
 * windows the daily values are computed first and then averaged/summed, so a
 * day with three weigh-ins does not outvote a day with one.
 */
export async function aggregateOver(
  metricKey: string,
  fromDay: string,
  toDay: string,
  aggregate: Aggregate,
): Promise<number | null> {
  const series = await dailySeries(metricKey, fromDay, toDay);
  return collapse(series.map((s) => s.value), aggregate);
}

export interface LatestPoint {
  value: number;
  day: string;
  occurredAt: Date;
  source: string;
  unit: string;
}

export async function latestPoint(metricKey: string): Promise<LatestPoint | null> {
  const [row] = await db
    .select({
      value: metricPoints.value,
      day: metricPoints.day,
      occurredAt: metricPoints.occurredAt,
      source: metricPoints.source,
      unit: metricPoints.unit,
    })
    .from(metricPoints)
    .where(eq(metricPoints.metricKey, metricKey))
    .orderBy(desc(metricPoints.occurredAt))
    .limit(1);

  if (!row) return null;
  return {
    value: Number(row.value),
    day: String(row.day),
    occurredAt: row.occurredAt,
    source: row.source,
    unit: row.unit,
  };
}

/** Which metrics have any data at all - used to build the dashboard. */
export async function activeMetricKeys(sinceDay: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ metricKey: metricPoints.metricKey })
    .from(metricPoints)
    .where(gte(metricPoints.day, sinceDay));
  return rows.map((r) => r.metricKey);
}
