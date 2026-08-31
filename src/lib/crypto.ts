import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { env } from './env';

/**
 * AES-256-GCM for provider tokens at rest.
 *
 * Stored form is `v1.<iv>.<authTag>.<ciphertext>`, all base64url. The version
 * prefix means a future key rotation or algorithm change can decrypt old rows
 * instead of orphaning every connection.
 */

const VERSION = 'v1';

function key(): Buffer {
  const raw = env.encryptionKey;
  if (!raw) {
    throw new Error(
      'ENCRYPTION_KEY is not set. Generate one with `openssl rand -base64 32`. ' +
        'Provider connections cannot be stored without it.',
    );
  }
  const buf = Buffer.from(raw, 'base64');
  if (buf.length !== 32) {
    throw new Error(`ENCRYPTION_KEY must decode to exactly 32 bytes, got ${buf.length}.`);
  }
  return buf;
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ct.toString('base64url')].join('.');
}

export function decrypt(payload: string): string {
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Encrypted value is malformed or uses an unknown version.');
  }
  const [, ivB64, tagB64, ctB64] = parts as [string, string, string, string];
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64url')), decipher.final()]).toString('utf8');
}

/** Hash a password for AUTH_PASSWORD_HASH. Matches the recipe in .env.example. */
export function hashPassword(password: string): string {
  return scryptSync(password, 'vitals-auth', 64).toString('hex');
}

export function verifyPassword(password: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password), 'hex');
  let expected: Buffer;
  try {
    expected = Buffer.from(expectedHex, 'hex');
  } catch {
    return false;
  }
  // timingSafeEqual throws on length mismatch, which itself leaks length; a
  // constant-length hash makes that a non-issue but guard anyway.
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
