import {
  pgTable,
  text,
  timestamp,
  numeric,
  integer,
  boolean,
  jsonb,
  date,
  uuid,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/* ---------------------------------------------------------------------------
 * Provider connections
 *
 * OAuth tokens are stored encrypted (AES-256-GCM, see src/lib/crypto.ts). The
 * DB never holds a usable token in plaintext.
 * ------------------------------------------------------------------------- */

export const providerAccounts = pgTable(
  'provider_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: text('provider').notNull(), // 'oura' | 'withings' | 'strava'
    externalUserId: text('external_user_id'),
    accessTokenEnc: text('access_token_enc').notNull(),
    refreshTokenEnc: text('refresh_token_enc'),
    // Absolute expiry of the access token. Refreshed lazily on demand.
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    scope: text('scope'),
    // Watermark: the newest data timestamp we have successfully pulled. Lets a
    // sync ask only for what changed instead of re-walking all history.
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    status: text('status').notNull().default('active'), // active | needs_reauth | disabled
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('provider_accounts_provider_key').on(t.provider)],
);

export const syncRuns = pgTable(
  'sync_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: text('provider').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    status: text('status').notNull().default('running'), // running | ok | error
    pointsWritten: integer('points_written').notNull().default(0),
    message: text('message'),
  },
  (t) => [index('sync_runs_provider_started').on(t.provider, t.startedAt)],
);

/* ---------------------------------------------------------------------------
 * Unified metric time-series
 *
 * Every scalar observation lands here regardless of origin: weight from
 * Withings, sleep from Oura, protein from a MacroFactor CSV, a manually logged
 * red-light session length. One table means the dashboard, goals and alert
 * rules all speak a single language (`metricKey`) and any new source is just
 * another writer.
 *
 * Dedupe key is (metricKey, source, occurredAt). Re-running a sync over a
 * window it already covered updates in place rather than duplicating, so syncs
 * are safe to retry and overlap.
 * ------------------------------------------------------------------------- */

export const metricPoints = pgTable(
  'metric_points',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    metricKey: text('metric_key').notNull(), // see src/metrics/catalog.ts
    // Instant the observation belongs to.
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    // Local calendar day, denormalised so daily rollups don't fight timezones.
    day: date('day').notNull(),
    value: numeric('value', { precision: 14, scale: 4 }).notNull(),
    unit: text('unit').notNull(),
    source: text('source').notNull(), // 'oura' | 'withings' | 'macrofactor' | 'manual' | ...
    externalId: text('external_id'),
    meta: jsonb('meta').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('metric_points_dedupe').on(t.metricKey, t.source, t.occurredAt),
    index('metric_points_key_day').on(t.metricKey, t.day),
    index('metric_points_day').on(t.day),
  ],
);

/* ---------------------------------------------------------------------------
 * Workouts and strength work
 *
 * Cardio/endurance sessions (Strava, TrainingPeaks) and gym sessions share a
 * header row; strength sets hang off it.
 * ------------------------------------------------------------------------- */

export const workouts = pgTable(
  'workouts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    source: text('source').notNull(),
    externalId: text('external_id'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    day: date('day').notNull(),
    kind: text('kind').notNull(), // 'run' | 'ride' | 'strength' | 'swim' | ...
    name: text('name'),
    durationSec: integer('duration_sec'),
    distanceM: numeric('distance_m', { precision: 12, scale: 2 }),
    elevationGainM: numeric('elevation_gain_m', { precision: 10, scale: 2 }),
    avgHr: integer('avg_hr'),
    maxHr: integer('max_hr'),
    calories: integer('calories'),
    // Training load if the source provides one (TrainingPeaks TSS, Strava
    // suffer score). Unit differs by source, so keep the source alongside.
    load: numeric('load', { precision: 10, scale: 2 }),
    loadKind: text('load_kind'),
    // Planned workouts (from an uploaded plan) vs. what actually happened.
    isPlanned: boolean('is_planned').notNull().default(false),
    planId: uuid('plan_id').references(() => plans.id, { onDelete: 'set null' }),
    notes: text('notes'),
    raw: jsonb('raw').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('workouts_source_external').on(t.source, t.externalId),
    index('workouts_day').on(t.day),
    index('workouts_kind_day').on(t.kind, t.day),
  ],
);

export const strengthSets = pgTable(
  'strength_sets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workoutId: uuid('workout_id')
      .notNull()
      .references(() => workouts.id, { onDelete: 'cascade' }),
    exercise: text('exercise').notNull(),
    // Normalised for grouping: lowercased, punctuation stripped. "Bench Press"
    // and "bench press" are the same movement for volume/PR tracking.
    exerciseKey: text('exercise_key').notNull(),
    setIndex: integer('set_index').notNull(),
    reps: integer('reps'),
    weight: numeric('weight', { precision: 10, scale: 2 }),
    weightUnit: text('weight_unit').notNull().default('lb'),
    rpe: numeric('rpe', { precision: 4, scale: 2 }),
    isWarmup: boolean('is_warmup').notNull().default(false),
    notes: text('notes'),
  },
  (t) => [
    index('strength_sets_workout').on(t.workoutId),
    index('strength_sets_exercise').on(t.exerciseKey),
  ],
);

/* ---------------------------------------------------------------------------
 * Bloodwork
 *
 * A panel is one draw; results are the analytes on it. Reference ranges are
 * stored per result because labs differ and ranges change over time - copying
 * the range off the report you were handed keeps old results interpretable.
 * ------------------------------------------------------------------------- */

export const labPanels = pgTable(
  'lab_panels',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    drawnOn: date('drawn_on').notNull(),
    lab: text('lab'),
    panelName: text('panel_name'),
    notes: text('notes'),
    sourceFile: text('source_file'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('lab_panels_drawn_on').on(t.drawnOn)],
);

export const labResults = pgTable(
  'lab_results',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    panelId: uuid('panel_id')
      .notNull()
      .references(() => labPanels.id, { onDelete: 'cascade' }),
    analyte: text('analyte').notNull(),
    analyteKey: text('analyte_key').notNull(), // normalised, e.g. 'hdl_cholesterol'
    value: numeric('value', { precision: 14, scale: 4 }),
    // Some results are qualitative ("Negative", "<0.1"). Keep the text too.
    valueText: text('value_text'),
    unit: text('unit'),
    refLow: numeric('ref_low', { precision: 14, scale: 4 }),
    refHigh: numeric('ref_high', { precision: 14, scale: 4 }),
    flag: text('flag'), // 'low' | 'high' | 'normal' | null - as reported by the lab
  },
  (t) => [
    index('lab_results_panel').on(t.panelId),
    index('lab_results_analyte').on(t.analyteKey),
  ],
);

/* ---------------------------------------------------------------------------
 * Practices: meditation, red light, sauna, cold - anything that is
 * "did it, for this long, at this time".
 * ------------------------------------------------------------------------- */

export const practiceSessions = pgTable(
  'practice_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kind: text('kind').notNull(), // 'meditation' | 'red_light' | 'sauna' | 'cold_plunge' | ...
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    day: date('day').notNull(),
    durationMin: numeric('duration_min', { precision: 8, scale: 2 }).notNull(),
    // Free-form per-practice detail: {"panel":"full body","distance_cm":30} for
    // red light, {"style":"vipassana"} for meditation.
    detail: jsonb('detail').$type<Record<string, unknown>>(),
    source: text('source').notNull().default('manual'),
    externalId: text('external_id'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('practice_sessions_kind_day').on(t.kind, t.day),
    uniqueIndex('practice_sessions_dedupe').on(t.source, t.externalId),
  ],
);

/* ---------------------------------------------------------------------------
 * Plans and goals
 *
 * A plan is an uploaded artefact (training block PDF, diet spreadsheet). Goals
 * are the machine-readable targets the alert engine actually checks; a plan can
 * own goals, or you can set standalone ones.
 * ------------------------------------------------------------------------- */

export const plans = pgTable(
  'plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kind: text('kind').notNull(), // 'workout' | 'diet' | 'supplement' | 'other'
    title: text('title').notNull(),
    startsOn: date('starts_on'),
    endsOn: date('ends_on'),
    isActive: boolean('is_active').notNull().default(true),
    // Original upload, kept so you can always look at what you were handed.
    fileName: text('file_name'),
    filePath: text('file_path'),
    fileMime: text('file_mime'),
    // Structured content when the upload was parseable (CSV/JSON plans).
    structured: jsonb('structured').$type<Record<string, unknown>>(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('plans_kind_active').on(t.kind, t.isActive)],
);

export const goals = pgTable(
  'goals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    planId: uuid('plan_id').references(() => plans.id, { onDelete: 'cascade' }),
    metricKey: text('metric_key').notNull(),
    label: text('label'),
    // How the target is judged. 'at_least'/'at_most' are one-sided; 'range'
    // uses both bounds; 'hit_target' is "get close to this" (macros).
    comparator: text('comparator').notNull(), // at_least | at_most | range | hit_target
    target: numeric('target', { precision: 14, scale: 4 }),
    targetLow: numeric('target_low', { precision: 14, scale: 4 }),
    targetHigh: numeric('target_high', { precision: 14, scale: 4 }),
    unit: text('unit'),
    // Evaluate the metric over this window before comparing.
    window: text('window').notNull().default('day'), // day | week | rolling_7 | rolling_28
    aggregate: text('aggregate').notNull().default('sum'), // sum | avg | latest | min | max | count
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('goals_metric_active').on(t.metricKey, t.isActive)],
);

/* ---------------------------------------------------------------------------
 * Alerting
 * ------------------------------------------------------------------------- */

export const alertRules = pgTable(
  'alert_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    // threshold : compare an aggregate against a bound
    // trend     : compare recent window against an earlier one
    // streak    : N consecutive days on the wrong side of a bound
    // missing   : no data for a metric in N days (a broken sync, usually)
    // goal      : derived from a row in `goals`
    kind: text('kind').notNull(),
    metricKey: text('metric_key'),
    goalId: uuid('goal_id').references(() => goals.id, { onDelete: 'cascade' }),
    // Defaulted rather than required: a 'goal' rule carries no config of its
    // own - its thresholds live on the referenced goals row.
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    severity: text('severity').notNull().default('info'), // info | warn | urgent
    channels: text('channels').array().notNull().default(['digest']), // digest | email | push
    // Don't re-fire the same rule more often than this.
    cooldownHours: integer('cooldown_hours').notNull().default(20),
    isActive: boolean('is_active').notNull().default(true),
    lastFiredAt: timestamp('last_fired_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('alert_rules_active').on(t.isActive)],
);

export const alertEvents = pgTable(
  'alert_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ruleId: uuid('rule_id').references(() => alertRules.id, { onDelete: 'set null' }),
    firedAt: timestamp('fired_at', { withTimezone: true }).notNull().defaultNow(),
    day: date('day').notNull(),
    severity: text('severity').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    metricKey: text('metric_key'),
    observed: numeric('observed', { precision: 14, scale: 4 }),
    // Which channels actually accepted it, so a failed send is visible.
    delivered: text('delivered').array().notNull().default([]),
    deliveryError: text('delivery_error'),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
  },
  (t) => [index('alert_events_day').on(t.day), index('alert_events_rule').on(t.ruleId)],
);

/* ---------------------------------------------------------------------------
 * Import bookkeeping - so a re-uploaded file doesn't double-count.
 * ------------------------------------------------------------------------- */

export const imports = pgTable(
  'imports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kind: text('kind').notNull(), // macrofactor | strength | trainingpeaks | bloodwork
    fileName: text('file_name').notNull(),
    // SHA-256 of the file bytes; a repeat upload is detected and reported.
    fileHash: text('file_hash').notNull(),
    rowsRead: integer('rows_read').notNull().default(0),
    rowsWritten: integer('rows_written').notNull().default(0),
    rowsSkipped: integer('rows_skipped').notNull().default(0),
    warnings: jsonb('warnings').$type<string[]>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('imports_hash').on(t.fileHash)],
);

export const sessions = pgTable('sessions', {
  token: text('token').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
