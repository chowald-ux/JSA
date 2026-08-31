import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { metricPoints } from '@/db/schema';
import { describeMetric } from './catalog';

export interface PointInput {
  metricKey: string;
  occurredAt: Date;
  value: number;
  source: string;
  /** Overrides the catalog unit. Only pass this for lab results. */
  unit?: string;
  externalId?: string;
  meta?: Record<string, unknown>;
  /**
   * Local calendar day this point belongs to. Providers that report a "day"
   * should pass theirs - Oura's sleep for the night of the 4th is labelled the
   * 5th by wall clock but belongs to the 4th, and only the provider knows that.
   */
  day?: string;
}

/** YYYY-MM-DD for a Date in the given IANA timezone. */
export function localDay(d: Date, timeZone: string): string {
  // en-CA gives ISO-ordered date parts, which is exactly YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * Insert points, updating in place on a repeat.
 *
 * Syncs deliberately re-request a window they have already seen (providers
 * revise data - Oura rescores a night, Withings corrects a weigh-in), so the
 * unique key (metricKey, source, occurredAt) plus an upsert makes re-running a
 * sync both safe and self-healing. Returns the number of rows written.
 */
export async function writePoints(points: PointInput[], timeZone: string): Promise<number> {
  const rows = points
    .filter((p) => Number.isFinite(p.value))
    .map((p) => ({
      metricKey: p.metricKey,
      occurredAt: p.occurredAt,
      day: p.day ?? localDay(p.occurredAt, timeZone),
      value: String(p.value),
      unit: p.unit ?? describeMetric(p.metricKey).unit,
      source: p.source,
      externalId: p.externalId ?? null,
      meta: p.meta ?? null,
    }));

  if (rows.length === 0) return 0;

  // Chunked so a large backfill doesn't build one enormous statement.
  const CHUNK = 500;
  let written = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const res = await db
      .insert(metricPoints)
      .values(chunk)
      .onConflictDoUpdate({
        target: [metricPoints.metricKey, metricPoints.source, metricPoints.occurredAt],
        set: {
          value: sql`excluded.value`,
          unit: sql`excluded.unit`,
          day: sql`excluded.day`,
          meta: sql`excluded.meta`,
          externalId: sql`excluded.external_id`,
        },
      })
      .returning({ id: metricPoints.id });
    written += res.length;
  }
  return written;
}
