import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';
import { env } from '@/lib/env';

/**
 * One pooled client per process. Next dev-mode hot reload re-evaluates modules,
 * so the client is cached on globalThis to avoid leaking connections.
 */
const globalForDb = globalThis as unknown as { __vitalsSql?: ReturnType<typeof postgres> };

const sql = globalForDb.__vitalsSql ?? postgres(env.databaseUrl, { max: 10 });
if (process.env.NODE_ENV !== 'production') globalForDb.__vitalsSql = sql;

export const db = drizzle(sql, { schema });
export { schema, sql };
