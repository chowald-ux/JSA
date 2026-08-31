import { and, desc, eq, gte } from 'drizzle-orm';
import { db } from '@/db';
import { practiceSessions } from '@/db/schema';
import { env } from '@/lib/env';
import { PRACTICE_METRIC_BY_KIND } from './catalog';
import { localDay, writePoints } from './write';

/**
 * Manual practice logging - meditation, red light, sauna, cold, breathwork.
 *
 * Each session is stored in full (with its own detail blob) and also rolled up
 * into a metric point, so "20 minutes of red light" both keeps its notes and
 * counts toward a weekly-minutes goal without special-casing.
 */

export interface LogPracticeInput {
  kind: string;
  durationMin: number;
  occurredAt?: Date;
  detail?: Record<string, unknown>;
  notes?: string;
}

export async function logPractice(input: LogPracticeInput): Promise<{ id: string; day: string }> {
  const metricKey = PRACTICE_METRIC_BY_KIND.get(input.kind);
  if (!metricKey) throw new Error(`Unknown practice kind: ${input.kind}`);
  if (!Number.isFinite(input.durationMin) || input.durationMin <= 0) {
    throw new Error('Duration must be a positive number of minutes.');
  }

  const occurredAt = input.occurredAt ?? new Date();
  const day = localDay(occurredAt, env.timezone);

  // The dedupe key is (source, externalId); a manual entry gets a unique id so
  // logging two sessions in the same minute keeps both.
  const externalId = `${input.kind}:${occurredAt.toISOString()}:${Math.random().toString(36).slice(2, 8)}`;

  const [row] = await db
    .insert(practiceSessions)
    .values({
      kind: input.kind,
      occurredAt,
      day,
      durationMin: String(input.durationMin),
      detail: input.detail ?? null,
      notes: input.notes ?? null,
      source: 'manual',
      externalId,
    })
    .returning({ id: practiceSessions.id });

  if (!row) throw new Error('Failed to record the session.');

  await writePoints(
    [
      {
        metricKey,
        occurredAt,
        day,
        value: input.durationMin,
        source: 'manual',
        externalId,
        meta: input.detail ?? undefined,
      },
    ],
    env.timezone,
  );

  return { id: row.id, day };
}

export async function recentPractices(kind: string | undefined, sinceDay: string, limit = 50) {
  const where = kind
    ? and(eq(practiceSessions.kind, kind), gte(practiceSessions.day, sinceDay))
    : gte(practiceSessions.day, sinceDay);

  return db
    .select()
    .from(practiceSessions)
    .where(where)
    .orderBy(desc(practiceSessions.occurredAt))
    .limit(limit);
}

export async function deletePractice(id: string): Promise<void> {
  await db.delete(practiceSessions).where(eq(practiceSessions.id, id));
}
