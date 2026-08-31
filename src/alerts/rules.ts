import { describeMetric } from '@/metrics/catalog';
import { addDays, linearTrendPerDay, mean, type Aggregate, type DailyValue } from '@/metrics/pure';

/**
 * Rule evaluation.
 *
 * Each rule kind is a pure-ish function from (config, day) to an optional
 * finding. Keeping the shapes narrow and the maths in one place means a new
 * rule kind is a single switch arm plus a config type, and the whole set can be
 * unit-tested without a database by injecting a series loader.
 */

export type Severity = 'info' | 'warn' | 'urgent';

export interface Finding {
  title: string;
  body: string;
  severity: Severity;
  metricKey?: string;
  observed?: number;
}

export interface ThresholdConfig {
  comparator: 'at_least' | 'at_most' | 'range';
  value?: number;
  low?: number;
  high?: number;
  window?: 'day' | 'rolling_7' | 'rolling_28';
  aggregate?: Aggregate;
}

export interface TrendConfig {
  /** Compare the mean of the last `recentDays` against the `priorDays` before it. */
  recentDays: number;
  priorDays: number;
  /** Fire when the change exceeds this, as a fraction (0.1 = 10%). */
  changePct: number;
  /** Which direction is worth flagging. */
  direction: 'increase' | 'decrease' | 'either';
}

export interface StreakConfig {
  comparator: 'at_least' | 'at_most';
  value: number;
  /** Consecutive days on the wrong side before firing. */
  days: number;
}

export interface MissingConfig {
  /** Fire when there has been no data for this many days. */
  days: number;
}

export type RuleConfig = ThresholdConfig | TrendConfig | StreakConfig | MissingConfig;

/** Loader indirection so the rule maths is testable without a database. */
export interface SeriesLoader {
  daily(metricKey: string, fromDay: string, toDay: string): Promise<DailyValue[]>;
  aggregate(metricKey: string, fromDay: string, toDay: string, agg: Aggregate): Promise<number | null>;
}

function fmt(value: number, metricKey: string): string {
  const m = describeMetric(metricKey);
  const rounded = value.toFixed(m.precision);
  return m.unit ? `${rounded} ${m.unit}` : rounded;
}

function windowStart(day: string, window: ThresholdConfig['window']): string {
  if (window === 'rolling_7') return addDays(day, -6);
  if (window === 'rolling_28') return addDays(day, -27);
  return day;
}

/** Reads naturally in "Your {label} is ...": "protein today", "7-day average sleep". */
function windowLabel(window: ThresholdConfig['window']): string {
  if (window === 'rolling_7') return '7-day average';
  if (window === 'rolling_28') return '28-day average';
  return 'today';
}

export async function evaluateThreshold(
  metricKey: string,
  cfg: ThresholdConfig,
  day: string,
  severity: Severity,
  loader: SeriesLoader,
): Promise<Finding | null> {
  const m = describeMetric(metricKey);
  const from = windowStart(day, cfg.window);
  const agg = cfg.aggregate ?? (cfg.window === 'day' || !cfg.window ? m.dailyAggregate : 'avg');
  const observed = await loader.aggregate(metricKey, from, day, agg);
  if (observed === null) return null;

  // "protein today" vs "7-day average protein" - the window sits after the
  // metric for a daily check and before it for a rolling one.
  const w = windowLabel(cfg.window);
  const label = w === 'today' ? `${m.label.toLowerCase()} today` : `${w} ${m.label.toLowerCase()}`;

  if (cfg.comparator === 'at_least' && cfg.value !== undefined && observed < cfg.value) {
    return {
      title: `${m.label} below target`,
      body: `Your ${label} is ${fmt(observed, metricKey)}, under the ${fmt(cfg.value, metricKey)} target.`,
      severity,
      metricKey,
      observed,
    };
  }
  if (cfg.comparator === 'at_most' && cfg.value !== undefined && observed > cfg.value) {
    return {
      title: `${m.label} above limit`,
      body: `Your ${label} is ${fmt(observed, metricKey)}, over the ${fmt(cfg.value, metricKey)} limit.`,
      severity,
      metricKey,
      observed,
    };
  }
  if (cfg.comparator === 'range') {
    const under = cfg.low !== undefined && observed < cfg.low;
    const over = cfg.high !== undefined && observed > cfg.high;
    if (under || over) {
      const bound = under ? cfg.low : cfg.high;
      return {
        title: `${m.label} outside range`,
        body:
          `Your ${label} is ${fmt(observed, metricKey)}, ${under ? 'below' : 'above'} the ` +
          `${fmt(bound as number, metricKey)} ${under ? 'floor' : 'ceiling'}.`,
        severity,
        metricKey,
        observed,
      };
    }
  }
  return null;
}

export async function evaluateTrend(
  metricKey: string,
  cfg: TrendConfig,
  day: string,
  severity: Severity,
  loader: SeriesLoader,
): Promise<Finding | null> {
  const m = describeMetric(metricKey);
  const recentFrom = addDays(day, -(cfg.recentDays - 1));
  const priorTo = addDays(recentFrom, -1);
  const priorFrom = addDays(priorTo, -(cfg.priorDays - 1));

  const [recent, prior] = await Promise.all([
    loader.daily(metricKey, recentFrom, day),
    loader.daily(metricKey, priorFrom, priorTo),
  ]);

  // Require at least half of each window to have data, otherwise a couple of
  // stray points can manufacture a dramatic "trend".
  if (recent.length < Math.ceil(cfg.recentDays / 2)) return null;
  if (prior.length < Math.ceil(cfg.priorDays / 2)) return null;

  const recentMean = mean(recent.map((r) => r.value));
  const priorMean = mean(prior.map((r) => r.value));
  if (recentMean === null || priorMean === null || priorMean === 0) return null;

  const change = (recentMean - priorMean) / Math.abs(priorMean);
  const increased = change > 0;

  if (Math.abs(change) < cfg.changePct) return null;
  if (cfg.direction === 'increase' && !increased) return null;
  if (cfg.direction === 'decrease' && increased) return null;

  const pct = (Math.abs(change) * 100).toFixed(0);
  return {
    title: `${m.label} trending ${increased ? 'up' : 'down'}`,
    body:
      `${m.label} averaged ${fmt(recentMean, metricKey)} over the last ${cfg.recentDays} days, ` +
      `${pct}% ${increased ? 'higher' : 'lower'} than the ${fmt(priorMean, metricKey)} of the ${cfg.priorDays} days before.`,
    severity,
    metricKey,
    observed: recentMean,
  };
}

export async function evaluateStreak(
  metricKey: string,
  cfg: StreakConfig,
  day: string,
  severity: Severity,
  loader: SeriesLoader,
): Promise<Finding | null> {
  const m = describeMetric(metricKey);
  const from = addDays(day, -(cfg.days * 2));
  const series = await loader.daily(metricKey, from, day);
  if (series.length === 0) return null;

  const byDay = new Map(series.map((s) => [s.day, s.value]));

  let streak = 0;
  for (let i = 0; i < cfg.days; i++) {
    const d = addDays(day, -i);
    const v = byDay.get(d);
    // A day with no data breaks the streak rather than counting as a miss -
    // an un-synced day is not evidence of a bad day.
    if (v === undefined) break;
    const bad = cfg.comparator === 'at_least' ? v < cfg.value : v > cfg.value;
    if (!bad) break;
    streak++;
  }

  if (streak < cfg.days) return null;

  return {
    title: `${m.label} off target ${streak} days running`,
    body:
      `${m.label} has been ${cfg.comparator === 'at_least' ? 'under' : 'over'} ` +
      `${fmt(cfg.value, metricKey)} for ${streak} consecutive days.`,
    severity,
    metricKey,
    observed: byDay.get(day),
  };
}

export async function evaluateMissing(
  metricKey: string,
  cfg: MissingConfig,
  day: string,
  severity: Severity,
  loader: SeriesLoader,
): Promise<Finding | null> {
  const m = describeMetric(metricKey);
  const from = addDays(day, -(cfg.days - 1));
  const series = await loader.daily(metricKey, from, day);
  if (series.length > 0) return null;

  return {
    title: `No ${m.label.toLowerCase()} data for ${cfg.days} days`,
    body:
      `Nothing has been recorded for ${m.label.toLowerCase()} since at least ${from}. ` +
      `This usually means a sync has stopped or a connection needs re-authorising.`,
    severity,
    metricKey,
  };
}

export { linearTrendPerDay };
