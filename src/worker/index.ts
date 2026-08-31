/**
 * Scheduler process.
 *
 * Deliberately a plain interval loop rather than a cron library: the only
 * schedules needed are "every N minutes" and "once a day at hour H", and a
 * loop that checks the clock every minute handles both, survives restarts
 * without state, and has no dependency to keep current.
 *
 * Runs migrations on boot so `docker compose up` on a fresh machine is the
 * whole install.
 */

import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from '@/lib/env';
import { syncAll } from '@/providers/sync';
import { evaluateAll, runDailyDigest } from '@/alerts/evaluate';
import { seedDefaultRules } from '@/alerts/defaults';
import { today } from '@/metrics/query';

const SYNC_INTERVAL_MIN = 60;

let lastSyncMinute = -1;
let lastDigestDay: string | null = null;

function log(...args: unknown[]) {
  console.log(`[worker ${new Date().toISOString()}]`, ...args);
}

async function runMigrations() {
  const sql = postgres(env.databaseUrl, { max: 1 });
  try {
    await migrate(drizzle(sql), { migrationsFolder: './drizzle' });
    log('migrations applied');
  } finally {
    await sql.end();
  }
}

async function doSync() {
  log('sync starting');
  const results = await syncAll();
  for (const r of results) {
    if (r.status === 'error') log(`sync ${r.provider}: ERROR - ${r.message}`);
    else if (r.status === 'skipped') log(`sync ${r.provider}: skipped (${r.message})`);
    else log(`sync ${r.provider}: ${r.pointsWritten} points, ${r.workoutsWritten} workouts`);
  }

  const fired = await evaluateAll();
  if (fired.length > 0) log(`alerts fired: ${fired.map((f) => f.ruleName).join(', ')}`);
}

async function tick() {
  const now = new Date();
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes();

  // Hourly sync, aligned to the hour boundary.
  if (Math.floor(minutes / SYNC_INTERVAL_MIN) !== lastSyncMinute) {
    lastSyncMinute = Math.floor(minutes / SYNC_INTERVAL_MIN);
    try {
      await doSync();
    } catch (err) {
      log('sync cycle failed:', err);
    }
  }

  // Daily digest at the configured local hour, once per local day.
  const localHour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: env.timezone, hour: 'numeric', hour12: false }).format(now),
  );
  const localDay = today(env.timezone);
  if (localHour === env.digestHour && lastDigestDay !== localDay) {
    lastDigestDay = localDay;
    try {
      const { sent, errors } = await runDailyDigest(localDay);
      log(`digest sent via [${sent.join(', ') || 'nothing configured'}]`);
      for (const e of errors) log(`digest delivery error: ${e}`);
    } catch (err) {
      log('digest failed:', err);
    }
  }
}

async function main() {
  log('starting');
  await runMigrations();
  const seeded = await seedDefaultRules();
  if (seeded > 0) log(`seeded ${seeded} default alert rules`);

  // One sync immediately so a fresh install shows data without waiting an hour.
  await tick();

  setInterval(() => {
    tick().catch((err) => log('tick failed:', err));
  }, 60_000);
}

main().catch((err) => {
  console.error('[worker] fatal:', err);
  process.exit(1);
});
