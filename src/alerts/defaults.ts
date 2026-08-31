import { db } from '@/db';
import { alertRules } from '@/db/schema';

/**
 * Starter rules, seeded on first run.
 *
 * These are deliberately conservative and mostly "something changed" or
 * "a sync broke" rather than opinions about what your numbers should be -
 * targets belong in goals, which you set yourself. All are editable and
 * deletable in the UI.
 */

export const DEFAULT_RULES: (typeof alertRules.$inferInsert)[] = [
  {
    name: 'Sleep well below normal',
    kind: 'trend',
    metricKey: 'sleep.duration',
    config: { recentDays: 3, priorDays: 14, changePct: 0.15, direction: 'decrease' },
    severity: 'warn',
    channels: ['digest', 'push'],
    cooldownHours: 48,
  },
  {
    name: 'HRV dropping',
    kind: 'trend',
    metricKey: 'recovery.hrv',
    config: { recentDays: 3, priorDays: 14, changePct: 0.2, direction: 'decrease' },
    severity: 'warn',
    channels: ['digest', 'push'],
    cooldownHours: 48,
  },
  {
    name: 'Resting heart rate elevated',
    kind: 'trend',
    metricKey: 'recovery.resting_hr',
    config: { recentDays: 3, priorDays: 14, changePct: 0.08, direction: 'increase' },
    severity: 'warn',
    channels: ['digest', 'push'],
    cooldownHours: 48,
  },
  {
    name: 'Weight moving fast',
    kind: 'trend',
    metricKey: 'body.weight',
    config: { recentDays: 7, priorDays: 21, changePct: 0.03, direction: 'either' },
    severity: 'info',
    channels: ['digest'],
    cooldownHours: 72,
  },
  // Sync-health rules. These are the ones that catch a silently dead
  // integration, which is the most common failure of a setup like this.
  {
    name: 'No sleep data in 3 days',
    kind: 'missing',
    metricKey: 'sleep.duration',
    config: { days: 3 },
    severity: 'warn',
    channels: ['digest', 'push'],
    cooldownHours: 72,
  },
  {
    name: 'No weight logged in 7 days',
    kind: 'missing',
    metricKey: 'body.weight',
    config: { days: 7 },
    severity: 'info',
    channels: ['digest'],
    cooldownHours: 96,
  },
  {
    name: 'No nutrition logged in 3 days',
    kind: 'missing',
    metricKey: 'nutrition.calories',
    config: { days: 3 },
    severity: 'info',
    channels: ['digest'],
    cooldownHours: 72,
  },
];

/** Insert the starter rules if there are none. Safe to call on every boot. */
export async function seedDefaultRules(): Promise<number> {
  const existing = await db.select({ id: alertRules.id }).from(alertRules).limit(1);
  if (existing.length > 0) return 0;
  await db.insert(alertRules).values(DEFAULT_RULES);
  return DEFAULT_RULES.length;
}
