import { beforeAll, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';

describe('token encryption', () => {
  beforeAll(() => {
    process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
  });

  it('round-trips a token', async () => {
    const { encrypt, decrypt } = await import('./crypto');
    const secret = 'oura_refresh_token_abc123';
    expect(decrypt(encrypt(secret))).toBe(secret);
  });

  it('produces a different ciphertext each time', async () => {
    const { encrypt } = await import('./crypto');
    expect(encrypt('same')).not.toBe(encrypt('same'));
  });

  it('rejects a tampered ciphertext rather than returning garbage', async () => {
    const { encrypt, decrypt } = await import('./crypto');
    const payload = encrypt('sensitive');
    const parts = payload.split('.');
    // Flip a byte in the ciphertext; GCM's auth tag must catch it.
    const ct = Buffer.from(parts[3] as string, 'base64url');
    ct[0] = (ct[0] ?? 0) ^ 0xff;
    parts[3] = ct.toString('base64url');
    expect(() => decrypt(parts.join('.'))).toThrow();
  });

  it('rejects an unknown version prefix', async () => {
    const { decrypt } = await import('./crypto');
    expect(() => decrypt('v9.a.b.c')).toThrow(/version/i);
  });

  it('verifies passwords and rejects wrong ones', async () => {
    const { hashPassword, verifyPassword } = await import('./crypto');
    const hash = hashPassword('correct horse');
    expect(verifyPassword('correct horse', hash)).toBe(true);
    expect(verifyPassword('wrong', hash)).toBe(false);
    expect(verifyPassword('correct horse', 'not-hex')).toBe(false);
  });
});
