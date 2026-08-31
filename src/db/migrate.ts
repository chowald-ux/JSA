import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

/**
 * Standalone migrator. Uses its own single connection (max: 1) as the Drizzle
 * migrator requires, and exits so it can run as a one-shot container step.
 */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required to run migrations.');
  const sql = postgres(url, { max: 1 });
  await migrate(drizzle(sql), { migrationsFolder: './drizzle' });
  await sql.end();
  console.log('[migrate] schema is up to date');
}

main().catch((err) => {
  console.error('[migrate] failed:', err);
  process.exit(1);
});
