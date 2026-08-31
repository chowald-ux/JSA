import { describe, expect, it } from 'vitest';
import {
  evaluateMissing,
  evaluateStreak,
  evaluateThreshold,
  evaluateTrend,
  type SeriesLoader,
} from './rules';
import type { DailyValue } from '@/metrics/query';

/** In-memory loader so rule maths is tested without a database. */
function loaderFor(series: Record<string, DailyValue[]>): SeriesLoader {
  const inRange = (rows: DailyValue[], from: string, to: string) =>
    rows.filter((r) => r.day >= from && r.day <= to);

  return {
    async daily(key, from, to) {
      return inRange(series[key] ?? [], from, to);
    },
    async aggregate(key, from, to, agg) {
      const rows = inRange(series[key] ?? [], from, to);
      if (rows.length === 0) return null;
      const values = rows.map((r) => r.value);
      if (agg === 'sum') return values.reduce((a, b) => a + b, 0);
      if (agg === 'avg') return values.reduce((a, b) => a + b, 0) / values.length;
      if (agg === 'min') return Math.min(...values);
      if (agg === 'max') return Math.max(...values);
      if (agg === 'count') return values.length;
      return values[values.length - 1] ?? null;
    },
  };
}

const days = (start: string, values: number[]): DailyValue[] =>
  values.map((value, i) => {
    const d = new Date(`${start}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return { day: d.toISOString().slice(0, 10), value };
  });

describe('threshold rules', () => {
  const loader = loaderFor({ 'nutrition.protein': days('2026-03-10', [120, 130, 140]) });

  it('fires when below an at_least target', async () => {
    const f = await evaluateThreshold(
      'nutrition.protein',
      { comparator: 'at_least', value: 180, window: 'day' },
      '2026-03-12',
      'warn',
      loader,
    );
    expect(f).not.toBeNull();
    expect(f?.observed).toBe(140);
    expect(f?.body).toContain('180');
  });

  it('stays quiet when the target is met', async () => {
    const f = await evaluateThreshold(
      'nutrition.protein',
      { comparator: 'at_least', value: 100, window: 'day' },
      '2026-03-12',
      'warn',
      loader,
    );
    expect(f).toBeNull();
  });

  it('averages over a rolling window rather than reading one day', async () => {
    const f = await evaluateThreshold(
      'nutrition.protein',
      { comparator: 'at_least', value: 135, window: 'rolling_7', aggregate: 'avg' },
      '2026-03-12',
      'warn',
      loader,
    );
    // mean(120,130,140) = 130, which is under 135.
    expect(f?.observed).toBeCloseTo(130);
  });

  it('fires on either side of a range', async () => {
    const low = await evaluateThreshold(
      'nutrition.protein',
      { comparator: 'range', low: 150, high: 200, window: 'day' },
      '2026-03-12',
      'info',
      loader,
    );
    expect(low?.body).toContain('below');

    const high = await evaluateThreshold(
      'nutrition.protein',
      { comparator: 'range', low: 50, high: 100, window: 'day' },
      '2026-03-12',
      'info',
      loader,
    );
    expect(high?.body).toContain('above');
  });

  it('returns null rather than firing when there is no data', async () => {
    const f = await evaluateThreshold(
      'nutrition.protein',
      { comparator: 'at_least', value: 180, window: 'day' },
      '2026-01-01',
      'warn',
      loader,
    );
    expect(f).toBeNull();
  });
});

describe('trend rules', () => {
  it('fires on a real decline', async () => {
    // 14 days at 8h, then 3 days at 6h: a 25% drop.
    const loader = loaderFor({
      'sleep.duration': days('2026-03-01', [...Array(14).fill(8), 6, 6, 6]),
    });
    const f = await evaluateTrend(
      'sleep.duration',
      { recentDays: 3, priorDays: 14, changePct: 0.15, direction: 'decrease' },
      '2026-03-17',
      'warn',
      loader,
    );
    expect(f).not.toBeNull();
    expect(f?.title).toContain('down');
  });

  it('ignores a decline when watching for increases', async () => {
    const loader = loaderFor({
      'sleep.duration': days('2026-03-01', [...Array(14).fill(8), 6, 6, 6]),
    });
    const f = await evaluateTrend(
      'sleep.duration',
      { recentDays: 3, priorDays: 14, changePct: 0.15, direction: 'increase' },
      '2026-03-17',
      'warn',
      loader,
    );
    expect(f).toBeNull();
  });

  it('does not fire on a change under the threshold', async () => {
    const loader = loaderFor({
      'sleep.duration': days('2026-03-01', [...Array(14).fill(8), 7.8, 7.8, 7.8]),
    });
    const f = await evaluateTrend(
      'sleep.duration',
      { recentDays: 3, priorDays: 14, changePct: 0.15, direction: 'either' },
      '2026-03-17',
      'warn',
      loader,
    );
    expect(f).toBeNull();
  });

  it('refuses to call a trend on sparse data', async () => {
    // Only one day present in each window - not enough to be meaningful.
    const loader = loaderFor({ 'sleep.duration': [{ day: '2026-03-17', value: 4 }] });
    const f = await evaluateTrend(
      'sleep.duration',
      { recentDays: 3, priorDays: 14, changePct: 0.15, direction: 'either' },
      '2026-03-17',
      'warn',
      loader,
    );
    expect(f).toBeNull();
  });
});

describe('streak rules', () => {
  it('fires after N consecutive bad days', async () => {
    const loader = loaderFor({ 'nutrition.protein': days('2026-03-10', [100, 100, 100]) });
    const f = await evaluateStreak(
      'nutrition.protein',
      { comparator: 'at_least', value: 180, days: 3 },
      '2026-03-12',
      'warn',
      loader,
    );
    expect(f).not.toBeNull();
    expect(f?.title).toContain('3 days');
  });

  it('resets when one day meets the target', async () => {
    const loader = loaderFor({ 'nutrition.protein': days('2026-03-10', [100, 200, 100]) });
    const f = await evaluateStreak(
      'nutrition.protein',
      { comparator: 'at_least', value: 180, days: 3 },
      '2026-03-12',
      'warn',
      loader,
    );
    expect(f).toBeNull();
  });

  it('treats a missing day as a break, not a miss', async () => {
    // No data for 2026-03-11: an un-synced day is not evidence of a bad day.
    const loader = loaderFor({
      'nutrition.protein': [
        { day: '2026-03-10', value: 100 },
        { day: '2026-03-12', value: 100 },
      ],
    });
    const f = await evaluateStreak(
      'nutrition.protein',
      { comparator: 'at_least', value: 180, days: 3 },
      '2026-03-12',
      'warn',
      loader,
    );
    expect(f).toBeNull();
  });
});

describe('missing-data rules', () => {
  it('fires when a metric has gone quiet', async () => {
    const loader = loaderFor({ 'sleep.duration': days('2026-03-01', [8, 8]) });
    const f = await evaluateMissing('sleep.duration', { days: 3 }, '2026-03-20', 'warn', loader);
    expect(f).not.toBeNull();
    expect(f?.body).toContain('sync');
  });

  it('stays quiet while data is flowing', async () => {
    const loader = loaderFor({ 'sleep.duration': days('2026-03-18', [8, 8, 8]) });
    const f = await evaluateMissing('sleep.duration', { days: 3 }, '2026-03-20', 'warn', loader);
    expect(f).toBeNull();
  });
});
