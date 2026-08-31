import { sql as raw } from 'drizzle-orm';
import { db } from '@/db';
import { workouts, strengthSets } from '@/db/schema';
import { env } from '@/lib/env';
import { writePoints, type PointInput } from '@/metrics/write';
import { parseCsv, resolveColumns, num, str, parseDay, parseInstant, type ImportReport } from './csv';
import { exerciseKey } from './normalize';

/**
 * Strength-training log import (Fit Records, FitNotes, Strong, Hevy).
 *
 * These apps all export the same shape - one row per set, with a date, an
 * exercise name, reps and weight - but disagree on every column name. Rather
 * than a separate importer per app, one alias set covers the common exports and
 * the file tells us which app it came from by which headers it has.
 *
 * Rows are grouped into one workout per calendar day. Set order within a day is
 * the file's row order, which is chronological in every export format checked.
 */

const SPEC = {
  date: { aliases: ['date', 'day', 'workout date', 'start time', 'datetime'], required: true },
  exercise: { aliases: ['exercise', 'exercise name', 'movement', 'title', 'workout name'], required: true },
  reps: { aliases: ['reps', 'rep', 'repetitions', 'quantity'] },
  weight: { aliases: ['weight', 'weight (lb)', 'weight (lbs)', 'weight (kg)', 'load', 'kg', 'lbs'] },
  unit: { aliases: ['unit', 'weight unit', 'units'] },
  rpe: { aliases: ['rpe', 'rir', 'intensity'] },
  setIndex: { aliases: ['set', 'set number', 'set order', 'set index'] },
  notes: { aliases: ['notes', 'comment', 'note'] },
  category: { aliases: ['category', 'muscle group', 'body part'] },
  time: { aliases: ['time', 'start time', 'timestamp'] },
} as const;

export { exerciseKey };

interface PendingSet {
  exercise: string;
  reps?: number;
  weight?: number;
  weightUnit: string;
  rpe?: number;
  setIndex: number;
  isWarmup: boolean;
  notes?: string;
}

export async function importStrengthLog(csvText: string, fileLabel: string): Promise<ImportReport> {
  const { headers, rows } = parseCsv(csvText);
  const res = resolveColumns(headers, SPEC);
  const warnings: string[] = [];

  if (res.missingRequired.length > 0) {
    throw new Error(
      `Not a recognisable strength log - missing ${res.missingRequired.join(' and ')}. ` +
        `Expected a row per set with a date and an exercise name. Headers seen: ${headers.join(', ') || '(none)'}`,
    );
  }

  // Unit can be a column, or baked into the weight header ("Weight (kg)").
  const weightHeader = res.matched.weight;
  const headerSaysKg = weightHeader ? /\bkg\b/i.test(weightHeader) : false;

  const byDay = new Map<string, { at: Date; sets: PendingSet[] }>();
  let skipped = 0;

  for (const row of rows) {
    const rawDate = str(row, res.matched.date);
    const day = parseDay(rawDate);
    const exercise = str(row, res.matched.exercise);
    if (!day || !exercise) {
      skipped++;
      continue;
    }

    const reps = num(row, res.matched.reps);
    const weight = num(row, res.matched.weight);
    // A row with neither reps nor weight is a header artefact or a rest-day
    // placeholder, not a set.
    if (reps === undefined && weight === undefined) {
      skipped++;
      continue;
    }

    const unitCell = str(row, res.matched.unit)?.toLowerCase();
    const weightUnit = unitCell?.includes('kg') || (!unitCell && headerSaysKg) ? 'kg' : 'lb';

    let bucket = byDay.get(day);
    if (!bucket) {
      const at = parseInstant(str(row, res.matched.time) ?? rawDate, day) ?? new Date(`${day}T12:00:00Z`);
      bucket = { at, sets: [] };
      byDay.set(day, bucket);
    }

    bucket.sets.push({
      exercise,
      reps,
      weight,
      weightUnit,
      rpe: num(row, res.matched.rpe),
      setIndex: num(row, res.matched.setIndex) ?? bucket.sets.length + 1,
      // Fit Records and FitNotes mark warmups in the notes field; treat a
      // leading "warmup"/"w/u" as one so it stays out of volume totals.
      isWarmup: /^(warm ?up|w\/u)\b/i.test(str(row, res.matched.notes) ?? ''),
      notes: str(row, res.matched.notes),
    });
  }

  if (byDay.size === 0) {
    throw new Error('No usable sets found in this file.');
  }

  const points: PointInput[] = [];
  let written = 0;

  for (const [day, bucket] of byDay) {
    // One workout per day per source file lineage. The external id is stable
    // across re-imports of the same day so re-uploading updates in place.
    const externalId = `strength:${day}`;

    const [workout] = await db
      .insert(workouts)
      .values({
        source: 'strength_import',
        externalId,
        startedAt: bucket.at,
        day,
        kind: 'strength',
        name: `Strength - ${day}`,
        notes: fileLabel,
      })
      .onConflictDoUpdate({
        target: [workouts.source, workouts.externalId],
        set: { startedAt: raw`excluded.started_at`, notes: raw`excluded.notes` },
      })
      .returning({ id: workouts.id });

    if (!workout) continue;

    // Replace this day's sets wholesale. A re-import is the corrected truth for
    // that day; merging would leave deleted sets behind.
    await db.delete(strengthSets).where(raw`${strengthSets.workoutId} = ${workout.id}`);

    if (bucket.sets.length > 0) {
      await db.insert(strengthSets).values(
        bucket.sets.map((s) => ({
          workoutId: workout.id,
          exercise: s.exercise,
          exerciseKey: exerciseKey(s.exercise),
          setIndex: s.setIndex,
          reps: s.reps ?? null,
          weight: s.weight != null ? String(s.weight) : null,
          weightUnit: s.weightUnit,
          rpe: s.rpe != null ? String(s.rpe) : null,
          isWarmup: s.isWarmup,
          notes: s.notes ?? null,
        })),
      );
    }
    written += bucket.sets.length;

    // Roll the day up into training volume so it can drive goals and alerts
    // alongside every other metric. Warmups excluded.
    const volumeLb = bucket.sets
      .filter((s) => !s.isWarmup && s.reps != null && s.weight != null)
      .reduce((sum, s) => sum + (s.weight ?? 0) * (s.reps ?? 0) * (s.weightUnit === 'kg' ? 2.2046226218 : 1), 0);

    if (volumeLb > 0) {
      points.push({
        metricKey: 'activity.strength_volume',
        occurredAt: bucket.at,
        day,
        value: Math.round(volumeLb),
        source: 'strength_import',
        externalId,
        meta: { sets: bucket.sets.length },
      });
    }
  }

  await writePoints(points, env.timezone);

  if (res.unusedHeaders.length > 0) {
    warnings.push(`Ignored column(s): ${res.unusedHeaders.slice(0, 12).join(', ')}`);
  }
  warnings.push(`Grouped ${written} set(s) into ${byDay.size} training day(s).`);

  return {
    rowsRead: rows.length,
    rowsWritten: written,
    rowsSkipped: skipped,
    warnings,
    matchedColumns: res.matched,
  };
}
