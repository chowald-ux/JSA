import { sql as raw } from 'drizzle-orm';
import { db } from '@/db';
import { workouts } from '@/db/schema';
import { env } from '@/lib/env';
import { writePoints, type PointInput } from '@/metrics/write';
import { metresToMiles, round } from '@/lib/units';
import { parseCsv, resolveColumns, num, str, parseDay, parseInstant, type ImportReport } from './csv';

/**
 * TrainingPeaks workout export.
 *
 * TrainingPeaks does have a Partners API, but access is partner-gated and
 * explicitly not granted for personal use, so a self-hosted app cannot sync
 * against it. What you *can* do is export your workouts from the TrainingPeaks
 * web app and drop the CSV here.
 *
 * Both completed and planned workouts export; planned rows are kept with
 * isPlanned set so the dashboard can show plan vs. actual.
 */

const SPEC = {
  date: { aliases: ['workoutday', 'date', 'day', 'workout date', 'title date'], required: true },
  title: { aliases: ['title', 'workout title', 'name', 'description'] },
  type: { aliases: ['workouttype', 'type', 'sport', 'activity type'] },
  durationSec: { aliases: ['timetotalinhours', 'duration', 'total time', 'elapsed time'] },
  distanceM: { aliases: ['distanceinmeters', 'distance', 'total distance'] },
  elevationM: { aliases: ['elevationgain', 'elevation gain', 'total elevation'] },
  avgHr: { aliases: ['heartratemin', 'heartrateaverage', 'average heart rate', 'avg hr'] },
  maxHr: { aliases: ['heartratemax', 'max heart rate', 'maximum heart rate'] },
  calories: { aliases: ['calories', 'energy', 'kcal'] },
  tss: { aliases: ['tss', 'tssactual', 'training stress score', 'trainingstressscore'] },
  planned: { aliases: ['planned', 'isplanned', 'workout type category'] },
  ifactor: { aliases: ['if', 'ifactual', 'intensity factor'] },
  notes: { aliases: ['coachcomments', 'athletecomments', 'notes', 'comments'] },
} as const;

export async function importTrainingPeaks(csvText: string): Promise<ImportReport> {
  const { headers, rows } = parseCsv(csvText);
  const res = resolveColumns(headers, SPEC);
  const warnings: string[] = [];

  if (res.missingRequired.length > 0) {
    throw new Error(
      `Not a recognisable TrainingPeaks export - no workout date column. ` +
        `Headers seen: ${headers.join(', ') || '(none)'}`,
    );
  }

  const durationHeader = res.matched.durationSec;
  // TrainingPeaks exports duration as decimal hours under "TimeTotalInHours";
  // other exports use seconds. Detect by header name, since a 1.5 could be
  // either.
  const durationIsHours = durationHeader ? /hour/i.test(durationHeader) : false;

  const points: PointInput[] = [];
  let written = 0;
  let skipped = 0;

  for (const [i, row] of rows.entries()) {
    const rawDate = str(row, res.matched.date);
    const day = parseDay(rawDate);
    if (!day) {
      skipped++;
      continue;
    }
    const startedAt = parseInstant(rawDate, day) ?? new Date(`${day}T12:00:00Z`);

    const title = str(row, res.matched.title);
    const kind = normaliseType(str(row, res.matched.type));

    const rawDuration = num(row, durationHeader);
    const durationSec =
      rawDuration != null ? Math.round(durationIsHours ? rawDuration * 3600 : rawDuration) : undefined;

    const distanceM = num(row, res.matched.distanceM);
    const tss = num(row, res.matched.tss);

    const plannedCell = str(row, res.matched.planned)?.toLowerCase();
    const isPlanned = plannedCell === 'true' || plannedCell === 'yes' || plannedCell === 'planned';

    // No stable per-row id in the export, so derive one from day + title +
    // ordinal. Re-importing the same file updates rather than duplicates.
    const externalId = `tp:${day}:${(title ?? kind ?? 'workout').slice(0, 40)}:${i}`;

    await db
      .insert(workouts)
      .values({
        source: 'trainingpeaks',
        externalId,
        startedAt,
        day,
        kind,
        name: title ?? null,
        durationSec: durationSec ?? null,
        distanceM: distanceM != null ? String(distanceM) : null,
        elevationGainM: num(row, res.matched.elevationM) != null ? String(num(row, res.matched.elevationM)) : null,
        avgHr: num(row, res.matched.avgHr) != null ? Math.round(num(row, res.matched.avgHr) as number) : null,
        maxHr: num(row, res.matched.maxHr) != null ? Math.round(num(row, res.matched.maxHr) as number) : null,
        calories: num(row, res.matched.calories) != null ? Math.round(num(row, res.matched.calories) as number) : null,
        load: tss != null ? String(tss) : null,
        loadKind: tss != null ? 'tss' : null,
        isPlanned,
        notes: str(row, res.matched.notes) ?? null,
        raw: { intensityFactor: num(row, res.matched.ifactor) },
      })
      .onConflictDoUpdate({
        target: [workouts.source, workouts.externalId],
        set: {
          startedAt: raw`excluded.started_at`,
          kind: raw`excluded.kind`,
          name: raw`excluded.name`,
          durationSec: raw`excluded.duration_sec`,
          distanceM: raw`excluded.distance_m`,
          load: raw`excluded.load`,
          isPlanned: raw`excluded.is_planned`,
        },
      });
    written++;

    // Only completed work contributes to daily metrics - a planned session is
    // an intention, not an observation.
    if (!isPlanned) {
      if (durationSec) {
        points.push({
          metricKey: 'activity.workout_duration',
          occurredAt: startedAt,
          day,
          value: round(durationSec / 60, 1),
          source: 'trainingpeaks',
          externalId,
          meta: { kind, name: title },
        });
      }
      if (distanceM) {
        points.push({
          metricKey: 'activity.workout_distance',
          occurredAt: startedAt,
          day,
          value: round(metresToMiles(distanceM), 3),
          source: 'trainingpeaks',
          externalId,
          meta: { kind },
        });
      }
      if (tss != null) {
        points.push({
          metricKey: 'activity.training_load',
          occurredAt: startedAt,
          day,
          value: tss,
          source: 'trainingpeaks',
          externalId,
          meta: { kind, loadKind: 'tss' },
        });
      }
    }
  }

  await writePoints(points, env.timezone);

  if (res.unusedHeaders.length > 0) {
    warnings.push(`Ignored column(s): ${res.unusedHeaders.slice(0, 12).join(', ')}`);
  }
  warnings.push(
    'TrainingPeaks has no personal-use API, so this is a manual export. Re-uploading the same export updates existing rows rather than duplicating them.',
  );

  return { rowsRead: rows.length, rowsWritten: written, rowsSkipped: skipped, warnings, matchedColumns: res.matched };
}

function normaliseType(type: string | undefined): string {
  const t = (type ?? '').toLowerCase();
  if (t.includes('run')) return 'run';
  if (t.includes('bike') || t.includes('cycl') || t.includes('ride')) return 'ride';
  if (t.includes('swim')) return 'swim';
  if (t.includes('strength') || t.includes('weight')) return 'strength';
  if (t.includes('walk') || t.includes('hike')) return 'walk';
  if (t.includes('row')) return 'row';
  return t.replace(/\s+/g, '_') || 'other';
}
