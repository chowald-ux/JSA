/**
 * The metric vocabulary.
 *
 * Every source writes `metricKey`s from this catalog, and goals, alert rules
 * and the dashboard read them. Adding a source means mapping its fields onto
 * existing keys where possible; adding a genuinely new measurement means adding
 * a key here first so it gets a unit, a direction and a display name everywhere
 * at once.
 *
 * `direction` says which way is better, and is what lets the UI colour a
 * change green or red without a special case per metric. 'neutral' means more
 * is not automatically better (resting HR is 'down', steps are 'up', carbs are
 * 'neutral' because it depends entirely on your goal).
 */

export type MetricDirection = 'up' | 'down' | 'neutral';
export type MetricGroup = 'body' | 'sleep' | 'activity' | 'nutrition' | 'recovery' | 'practice' | 'labs';

export interface MetricDef {
  key: string;
  label: string;
  unit: string;
  group: MetricGroup;
  direction: MetricDirection;
  /** How a day's worth of points collapses into one number. */
  dailyAggregate: 'sum' | 'avg' | 'latest' | 'max' | 'min';
  /** Decimal places for display. */
  precision: number;
  description?: string;
}

function def(m: MetricDef): MetricDef {
  return m;
}

export const METRICS: MetricDef[] = [
  // ---- Body composition (Withings) ----
  def({ key: 'body.weight', label: 'Weight', unit: 'lb', group: 'body', direction: 'neutral', dailyAggregate: 'avg', precision: 1 }),
  def({ key: 'body.fat_pct', label: 'Body fat', unit: '%', group: 'body', direction: 'down', dailyAggregate: 'avg', precision: 1 }),
  def({ key: 'body.lean_mass', label: 'Lean mass', unit: 'lb', group: 'body', direction: 'up', dailyAggregate: 'avg', precision: 1 }),
  def({ key: 'body.muscle_mass', label: 'Muscle mass', unit: 'lb', group: 'body', direction: 'up', dailyAggregate: 'avg', precision: 1 }),
  def({ key: 'body.bone_mass', label: 'Bone mass', unit: 'lb', group: 'body', direction: 'neutral', dailyAggregate: 'avg', precision: 1 }),
  def({ key: 'body.hydration', label: 'Hydration', unit: 'lb', group: 'body', direction: 'neutral', dailyAggregate: 'avg', precision: 1 }),
  def({ key: 'body.visceral_fat', label: 'Visceral fat', unit: 'index', group: 'body', direction: 'down', dailyAggregate: 'avg', precision: 1 }),

  // ---- Sleep (Oura) ----
  def({ key: 'sleep.duration', label: 'Sleep duration', unit: 'h', group: 'sleep', direction: 'up', dailyAggregate: 'sum', precision: 2 }),
  def({ key: 'sleep.efficiency', label: 'Sleep efficiency', unit: '%', group: 'sleep', direction: 'up', dailyAggregate: 'avg', precision: 0 }),
  def({ key: 'sleep.deep', label: 'Deep sleep', unit: 'h', group: 'sleep', direction: 'up', dailyAggregate: 'sum', precision: 2 }),
  def({ key: 'sleep.rem', label: 'REM sleep', unit: 'h', group: 'sleep', direction: 'up', dailyAggregate: 'sum', precision: 2 }),
  def({ key: 'sleep.light', label: 'Light sleep', unit: 'h', group: 'sleep', direction: 'neutral', dailyAggregate: 'sum', precision: 2 }),
  def({ key: 'sleep.awake', label: 'Awake time', unit: 'h', group: 'sleep', direction: 'down', dailyAggregate: 'sum', precision: 2 }),
  def({ key: 'sleep.latency', label: 'Sleep latency', unit: 'min', group: 'sleep', direction: 'down', dailyAggregate: 'avg', precision: 0 }),
  def({ key: 'sleep.score', label: 'Sleep score', unit: 'score', group: 'sleep', direction: 'up', dailyAggregate: 'avg', precision: 0 }),

  // ---- Recovery (Oura) ----
  def({ key: 'recovery.readiness', label: 'Readiness', unit: 'score', group: 'recovery', direction: 'up', dailyAggregate: 'avg', precision: 0 }),
  def({ key: 'recovery.hrv', label: 'HRV', unit: 'ms', group: 'recovery', direction: 'up', dailyAggregate: 'avg', precision: 0,
    description: 'Average overnight heart rate variability (rMSSD).' }),
  def({ key: 'recovery.resting_hr', label: 'Resting HR', unit: 'bpm', group: 'recovery', direction: 'down', dailyAggregate: 'avg', precision: 0 }),
  def({ key: 'recovery.body_temp_delta', label: 'Body temp deviation', unit: '°C', group: 'recovery', direction: 'neutral', dailyAggregate: 'avg', precision: 2 }),
  def({ key: 'recovery.respiratory_rate', label: 'Respiratory rate', unit: 'br/min', group: 'recovery', direction: 'neutral', dailyAggregate: 'avg', precision: 1 }),
  def({ key: 'recovery.spo2', label: 'SpO2', unit: '%', group: 'recovery', direction: 'up', dailyAggregate: 'avg', precision: 1 }),

  // ---- Activity (Oura / Strava) ----
  def({ key: 'activity.steps', label: 'Steps', unit: 'steps', group: 'activity', direction: 'up', dailyAggregate: 'max', precision: 0,
    description: 'Daily step count. Aggregated with max, not sum: a day may be reported more than once as it accrues.' }),
  def({ key: 'activity.calories_total', label: 'Total burn', unit: 'kcal', group: 'activity', direction: 'neutral', dailyAggregate: 'max', precision: 0 }),
  def({ key: 'activity.calories_active', label: 'Active burn', unit: 'kcal', group: 'activity', direction: 'up', dailyAggregate: 'max', precision: 0 }),
  def({ key: 'activity.score', label: 'Activity score', unit: 'score', group: 'activity', direction: 'up', dailyAggregate: 'avg', precision: 0 }),
  def({ key: 'activity.workout_duration', label: 'Training time', unit: 'min', group: 'activity', direction: 'up', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'activity.workout_distance', label: 'Distance', unit: 'mi', group: 'activity', direction: 'up', dailyAggregate: 'sum', precision: 2 }),
  def({ key: 'activity.training_load', label: 'Training load', unit: 'load', group: 'activity', direction: 'neutral', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'activity.strength_volume', label: 'Strength volume', unit: 'lb', group: 'activity', direction: 'up', dailyAggregate: 'sum', precision: 0,
    description: 'Sum of weight x reps across working sets.' }),

  // ---- Nutrition (MacroFactor) ----
  def({ key: 'nutrition.calories', label: 'Calories', unit: 'kcal', group: 'nutrition', direction: 'neutral', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'nutrition.protein', label: 'Protein', unit: 'g', group: 'nutrition', direction: 'up', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'nutrition.carbs', label: 'Carbs', unit: 'g', group: 'nutrition', direction: 'neutral', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'nutrition.fat', label: 'Fat', unit: 'g', group: 'nutrition', direction: 'neutral', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'nutrition.fiber', label: 'Fiber', unit: 'g', group: 'nutrition', direction: 'up', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'nutrition.sugar', label: 'Sugar', unit: 'g', group: 'nutrition', direction: 'down', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'nutrition.sodium', label: 'Sodium', unit: 'mg', group: 'nutrition', direction: 'neutral', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'nutrition.water', label: 'Water', unit: 'oz', group: 'nutrition', direction: 'up', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'nutrition.expenditure', label: 'Est. expenditure', unit: 'kcal', group: 'nutrition', direction: 'neutral', dailyAggregate: 'latest', precision: 0,
    description: "MacroFactor's adaptive TDEE estimate." }),

  // ---- Practices ----
  def({ key: 'practice.meditation', label: 'Meditation', unit: 'min', group: 'practice', direction: 'up', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'practice.red_light', label: 'Red light', unit: 'min', group: 'practice', direction: 'up', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'practice.sauna', label: 'Sauna', unit: 'min', group: 'practice', direction: 'up', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'practice.cold_plunge', label: 'Cold plunge', unit: 'min', group: 'practice', direction: 'up', dailyAggregate: 'sum', precision: 0 }),
  def({ key: 'practice.breathwork', label: 'Breathwork', unit: 'min', group: 'practice', direction: 'up', dailyAggregate: 'sum', precision: 0 }),
];

const BY_KEY = new Map(METRICS.map((m) => [m.key, m]));

export function getMetric(key: string): MetricDef | undefined {
  return BY_KEY.get(key);
}

/**
 * Lab results get a metric key derived at import time rather than enumerated
 * here - there are thousands of possible analytes and they carry their own
 * units and reference ranges on the result row.
 */
export function labMetricKey(analyteKey: string): string {
  return `labs.${analyteKey}`;
}

export function describeMetric(key: string): MetricDef {
  const found = BY_KEY.get(key);
  if (found) return found;
  if (key.startsWith('labs.')) {
    const analyte = key.slice(5);
    return {
      key,
      label: analyte.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      unit: '',
      group: 'labs',
      direction: 'neutral',
      dailyAggregate: 'latest',
      precision: 2,
    };
  }
  // Unknown keys still render rather than throwing - a source may write ahead
  // of the catalog and the dashboard should degrade, not break.
  return { key, label: key, unit: '', group: 'body', direction: 'neutral', dailyAggregate: 'avg', precision: 2 };
}

export const PRACTICE_KINDS = [
  { kind: 'meditation', metricKey: 'practice.meditation', label: 'Meditation' },
  { kind: 'red_light', metricKey: 'practice.red_light', label: 'Red light' },
  { kind: 'sauna', metricKey: 'practice.sauna', label: 'Sauna' },
  { kind: 'cold_plunge', metricKey: 'practice.cold_plunge', label: 'Cold plunge' },
  { kind: 'breathwork', metricKey: 'practice.breathwork', label: 'Breathwork' },
] as const;

export const PRACTICE_METRIC_BY_KIND: ReadonlyMap<string, string> = new Map(
  PRACTICE_KINDS.map((p) => [p.kind as string, p.metricKey as string]),
);
