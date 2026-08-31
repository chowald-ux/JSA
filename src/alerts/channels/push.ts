import { env } from '@/lib/env';

/**
 * Push delivery via ntfy or Pushover.
 *
 * ntfy is the default recommendation: free, self-hostable, and needs nothing
 * but a topic name. Pushover is supported for anyone already using it.
 */

export function pushConfigured(): boolean {
  return env.push !== null;
}

export type PushPriority = 'low' | 'default' | 'high';

export async function sendPush(title: string, message: string, priority: PushPriority = 'default'): Promise<void> {
  const cfg = env.push;
  if (!cfg) throw new Error('Push is not configured (set PUSH_PROVIDER and its topic/keys).');

  if (cfg.provider === 'ntfy') {
    const headers: Record<string, string> = {
      // Header values must be latin-1; strip anything outside it rather than
      // letting fetch throw on an em dash in a metric label.
      Title: toLatin1(title),
      Priority: priority === 'high' ? '4' : priority === 'low' ? '2' : '3',
    };
    if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;

    const res = await fetch(`${cfg.server}/${encodeURIComponent(cfg.topic)}`, {
      method: 'POST',
      headers,
      body: message,
    });
    if (!res.ok) {
      throw new Error(`ntfy returned ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
    }
    return;
  }

  const res = await fetch('https://api.pushover.net/1/messages.json', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      token: cfg.token,
      user: cfg.user,
      title,
      message,
      priority: priority === 'high' ? '1' : priority === 'low' ? '-1' : '0',
    }).toString(),
  });
  if (!res.ok) {
    throw new Error(`Pushover returned ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  }
}

/** ntfy headers are latin-1 only; replace anything that cannot encode. */
function toLatin1(s: string): string {
  return s.replace(/[^\x20-\xFF]/g, '-');
}
