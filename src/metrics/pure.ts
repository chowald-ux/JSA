/**
 * Pure time-series helpers: date arithmetic and simple statistics.
 *
 * Deliberately free of any database import so the alert rule engine can depend
 * on it without dragging a connection into scope. `query.ts` builds on this and
 * adds the actual data access.
 */

export type Aggregate = 'sum' | 'avg' | 'latest' | 'min' | 'max' | 'count';

export interface DailyValue {
  day: string;
  value: number;
}

/** YYYY-MM-DD arithmetic, done in UTC so it is not affected by the host's zone. */
export function addDays(day: string, delta: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function today(timeZone: string): string {
  // en-CA formats as YYYY-MM-DD, which is exactly the shape we store.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  );
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Least-squares slope over a daily series, as change per step. Used for the
 * trend direction indicator; the index stands in for the date, which is fine
 * because we only want direction and rough magnitude.
 */
export function linearTrendPerDay(series: DailyValue[]): number | null {
  if (series.length < 2) return null;
  const n = series.length;
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (const [i, p] of series.entries()) {
    sumX += i;
    sumY += p.value;
    sumXY += i * p.value;
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return null;
  return (n * sumXY - sumX * sumY) / denom;
}

/** Collapse an already-loaded daily series to one number. */
export function collapse(values: number[], aggregate: Aggregate): number | null {
  if (values.length === 0) return null;
  switch (aggregate) {
    case 'sum': return values.reduce((a, b) => a + b, 0);
    case 'avg': return values.reduce((a, b) => a + b, 0) / values.length;
    case 'min': return Math.min(...values);
    case 'max': return Math.max(...values);
    case 'count': return values.length;
    case 'latest': return values[values.length - 1] ?? null;
    default: return null;
  }
}
