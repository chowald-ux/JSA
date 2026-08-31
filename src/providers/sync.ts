import { eq, sql as raw } from 'drizzle-orm';
import { db } from '@/db';
import { providerAccounts, syncRuns, workouts as workoutsTable } from '@/db/schema';
import { decrypt, encrypt } from '@/lib/crypto';
import { env } from '@/lib/env';
import { writePoints } from '@/metrics/write';
import { ProviderHttpError } from './http';
import { getProvider } from './registry';
import type { OAuthTokens, ProviderId, WorkoutInput } from './types';

/** How far back a first sync reaches when there is no watermark yet. */
const INITIAL_BACKFILL_DAYS = 120;

/**
 * Re-request this much already-seen data on every sync. Providers revise
 * recent records - Oura rescores a night once it has more context, Strava
 * backfills HR after an upload - so a small overlap keeps the local copy
 * correct without a full re-walk. Writes are upserts, so overlap is free.
 */
const OVERLAP_DAYS = 3;

export interface SyncOutcome {
  provider: ProviderId;
  status: 'ok' | 'error' | 'skipped';
  pointsWritten: number;
  workoutsWritten: number;
  message?: string;
}

/** Refresh the access token if it is expired or close to it. */
async function ensureFreshToken(account: typeof providerAccounts.$inferSelect): Promise<string> {
  const provider = getProvider(account.provider);
  if (!provider) throw new Error(`Unknown provider: ${account.provider}`);

  const expiresAt = account.expiresAt?.getTime() ?? 0;
  // 5-minute skew so a token doesn't expire mid-sync.
  const stillValid = expiresAt > Date.now() + 5 * 60_000;
  if (stillValid) return decrypt(account.accessTokenEnc);

  if (!account.refreshTokenEnc) {
    throw new ProviderHttpError(
      `${account.provider} access token expired and no refresh token is stored. Reconnect the account.`,
      401,
      '',
    );
  }

  const tokens = await provider.refresh(decrypt(account.refreshTokenEnc));
  await persistTokens(account.provider as ProviderId, tokens, {
    // Withings rotates refresh tokens; keep the old one only if none came back.
    fallbackRefresh: account.refreshTokenEnc,
  });
  return tokens.accessToken;
}

export async function persistTokens(
  provider: ProviderId,
  tokens: OAuthTokens,
  opts: { fallbackRefresh?: string } = {},
): Promise<void> {
  const expiresAt = tokens.expiresIn ? new Date(Date.now() + tokens.expiresIn * 1000) : null;
  const refreshEnc = tokens.refreshToken ? encrypt(tokens.refreshToken) : (opts.fallbackRefresh ?? null);

  await db
    .insert(providerAccounts)
    .values({
      provider,
      externalUserId: tokens.externalUserId ?? null,
      accessTokenEnc: encrypt(tokens.accessToken),
      refreshTokenEnc: refreshEnc,
      expiresAt,
      scope: tokens.scope ?? null,
      status: 'active',
      lastError: null,
    })
    .onConflictDoUpdate({
      target: providerAccounts.provider,
      set: {
        accessTokenEnc: encrypt(tokens.accessToken),
        refreshTokenEnc: refreshEnc,
        expiresAt,
        scope: tokens.scope ?? null,
        externalUserId: tokens.externalUserId ?? null,
        status: 'active',
        lastError: null,
      },
    });
}

async function writeWorkouts(items: WorkoutInput[]): Promise<number> {
  if (items.length === 0) return 0;
  const rows = items.map((w) => ({
    source: w.source,
    externalId: w.externalId,
    startedAt: w.startedAt,
    day: w.day,
    kind: w.kind,
    name: w.name ?? null,
    durationSec: w.durationSec ?? null,
    distanceM: w.distanceM != null ? String(w.distanceM) : null,
    elevationGainM: w.elevationGainM != null ? String(w.elevationGainM) : null,
    avgHr: w.avgHr ?? null,
    maxHr: w.maxHr ?? null,
    calories: w.calories ?? null,
    load: w.load != null ? String(w.load) : null,
    loadKind: w.loadKind ?? null,
    raw: w.raw ?? null,
  }));

  const res = await db
    .insert(workoutsTable)
    .values(rows)
    .onConflictDoUpdate({
      target: [workoutsTable.source, workoutsTable.externalId],
      set: {
        startedAt: raw`excluded.started_at`,
        day: raw`excluded.day`,
        kind: raw`excluded.kind`,
        name: raw`excluded.name`,
        durationSec: raw`excluded.duration_sec`,
        distanceM: raw`excluded.distance_m`,
        elevationGainM: raw`excluded.elevation_gain_m`,
        avgHr: raw`excluded.avg_hr`,
        maxHr: raw`excluded.max_hr`,
        calories: raw`excluded.calories`,
        load: raw`excluded.load`,
        loadKind: raw`excluded.load_kind`,
        raw: raw`excluded.raw`,
      },
    })
    .returning({ id: workoutsTable.id });
  return res.length;
}

/** Sync one connected provider. Never throws: failures come back in the result. */
export async function syncProvider(providerId: ProviderId): Promise<SyncOutcome> {
  const provider = getProvider(providerId);
  if (!provider) return { provider: providerId, status: 'error', pointsWritten: 0, workoutsWritten: 0, message: 'Unknown provider' };

  const [account] = await db.select().from(providerAccounts).where(eq(providerAccounts.provider, providerId)).limit(1);
  if (!account) {
    return { provider: providerId, status: 'skipped', pointsWritten: 0, workoutsWritten: 0, message: 'Not connected' };
  }
  if (account.status === 'disabled') {
    return { provider: providerId, status: 'skipped', pointsWritten: 0, workoutsWritten: 0, message: 'Disabled' };
  }

  const [run] = await db.insert(syncRuns).values({ provider: providerId }).returning();

  try {
    const token = await ensureFreshToken(account);

    const until = new Date();
    const since = account.lastSyncedAt
      ? new Date(account.lastSyncedAt.getTime() - OVERLAP_DAYS * 86_400_000)
      : new Date(until.getTime() - INITIAL_BACKFILL_DAYS * 86_400_000);

    const result = await provider.fetchRange(token, since, until, env.timezone);
    const pointsWritten = await writePoints(result.points, env.timezone);
    const workoutsWritten = await writeWorkouts(result.workouts);

    await db
      .update(providerAccounts)
      .set({ lastSyncedAt: until, status: 'active', lastError: null })
      .where(eq(providerAccounts.provider, providerId));

    if (run) {
      await db
        .update(syncRuns)
        .set({ finishedAt: new Date(), status: 'ok', pointsWritten })
        .where(eq(syncRuns.id, run.id));
    }

    return { provider: providerId, status: 'ok', pointsWritten, workoutsWritten };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const needsReauth = err instanceof ProviderHttpError && err.needsReauth;

    await db
      .update(providerAccounts)
      .set({ status: needsReauth ? 'needs_reauth' : account.status, lastError: message.slice(0, 1000) })
      .where(eq(providerAccounts.provider, providerId));

    if (run) {
      await db
        .update(syncRuns)
        .set({ finishedAt: new Date(), status: 'error', message: message.slice(0, 1000) })
        .where(eq(syncRuns.id, run.id));
    }

    return { provider: providerId, status: 'error', pointsWritten: 0, workoutsWritten: 0, message };
  }
}

/** Sync every connected provider. One failure does not stop the others. */
export async function syncAll(): Promise<SyncOutcome[]> {
  const accounts = await db.select({ provider: providerAccounts.provider }).from(providerAccounts);
  const results: SyncOutcome[] = [];
  for (const a of accounts) {
    results.push(await syncProvider(a.provider as ProviderId));
  }
  return results;
}
