import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { and, eq, gt, lt } from 'drizzle-orm';
import { db } from '@/db';
import { sessions } from '@/db/schema';
import { env } from './env';
import { verifyPassword } from './crypto';

/**
 * Single-user session auth.
 *
 * This app holds bloodwork and body composition, so it should not be open on a
 * LAN, let alone the internet. One password, a random opaque session token in
 * an httpOnly cookie, and server-side session rows so a session can be revoked.
 *
 * If AUTH_PASSWORD_HASH is unset the app runs unlocked and says so loudly in
 * the UI - convenient for a first local run, not a state to leave it in.
 */

export const COOKIE_NAME = 'vitals_session';
const SESSION_DAYS = 30;

export function authEnabled(): boolean {
  return Boolean(env.authPasswordHash);
}

export async function createSession(password: string): Promise<string | null> {
  const hash = env.authPasswordHash;
  if (!hash) return null;
  if (!verifyPassword(password, hash)) return null;

  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({ token, expiresAt });

  // Opportunistic cleanup; no separate reaper job needed for a single user.
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));

  return token;
}

export async function isAuthenticated(): Promise<boolean> {
  if (!authEnabled()) return true;
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return false;

  const [row] = await db
    .select({ token: sessions.token })
    .from(sessions)
    .where(and(eq(sessions.token, token), gt(sessions.expiresAt, new Date())))
    .limit(1);

  return Boolean(row);
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.token, token));
}

/** Guard for cron/API routes called by the scheduler rather than the browser. */
export function checkCronSecret(request: Request): boolean {
  const secret = env.cronSecret;
  if (!secret) return false;
  const header = request.headers.get('authorization');
  return header === `Bearer ${secret}`;
}
