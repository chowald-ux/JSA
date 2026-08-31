/**
 * Environment access. Everything except DATABASE_URL is optional so a fresh
 * install boots with nothing configured and tells you what is missing in the
 * UI rather than crashing on import.
 */

function opt(name: string): string | undefined {
  const v = process.env[name];
  return v && v.length > 0 ? v : undefined;
}

function req(name: string): string {
  const v = opt(name);
  if (!v) throw new Error(`Missing required environment variable: ${name}`);
  return v;
}

export const env = {
  get databaseUrl() {
    return req('DATABASE_URL');
  },
  get appUrl() {
    return (opt('APP_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
  },
  get encryptionKey() {
    return opt('ENCRYPTION_KEY');
  },
  get authPasswordHash() {
    return opt('AUTH_PASSWORD_HASH');
  },
  get sessionSecret() {
    return opt('SESSION_SECRET');
  },
  get cronSecret() {
    return opt('CRON_SECRET');
  },
  get timezone() {
    return opt('TZ') ?? 'UTC';
  },
  get digestHour() {
    const n = Number(opt('DIGEST_HOUR') ?? '7');
    return Number.isFinite(n) && n >= 0 && n <= 23 ? n : 7;
  },
  oauth(provider: 'oura' | 'withings' | 'strava') {
    const prefix = provider.toUpperCase();
    const clientId = opt(`${prefix}_CLIENT_ID`);
    const clientSecret = opt(`${prefix}_CLIENT_SECRET`);
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  },
  get smtp() {
    const host = opt('SMTP_HOST');
    if (!host) return null;
    return {
      host,
      port: Number(opt('SMTP_PORT') ?? '587'),
      secure: opt('SMTP_SECURE') === 'true',
      user: opt('SMTP_USER'),
      pass: opt('SMTP_PASS'),
      from: opt('ALERT_EMAIL_FROM') ?? 'vitals@localhost',
      to: opt('ALERT_EMAIL_TO'),
    };
  },
  get push() {
    const provider = opt('PUSH_PROVIDER');
    if (provider === 'ntfy') {
      const topic = opt('NTFY_TOPIC');
      if (!topic) return null;
      return {
        provider: 'ntfy' as const,
        server: (opt('NTFY_SERVER') ?? 'https://ntfy.sh').replace(/\/$/, ''),
        topic,
        token: opt('NTFY_TOKEN'),
      };
    }
    if (provider === 'pushover') {
      const token = opt('PUSHOVER_TOKEN');
      const user = opt('PUSHOVER_USER');
      if (!token || !user) return null;
      return { provider: 'pushover' as const, token, user };
    }
    return null;
  },
};
