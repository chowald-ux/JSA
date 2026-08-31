/**
 * Small fetch wrapper shared by the provider adapters.
 *
 * Retries on 429 and 5xx with exponential backoff, honouring Retry-After when
 * the provider sends one. Strava in particular enforces a hard 15-minute window
 * (100 requests) and answers 429 rather than queueing, so a sync that trips the
 * limit needs to back off rather than hammer.
 */

export class ProviderHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(message);
    this.name = 'ProviderHttpError';
  }

  /** 401/403 mean the stored grant is no longer usable; the user must reconnect. */
  get needsReauth(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export async function httpJson<T>(
  url: string,
  init: RequestInit = {},
  opts: { retries?: number; label?: string } = {},
): Promise<T> {
  const retries = opts.retries ?? 3;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: { accept: 'application/json', ...(init.headers ?? {}) },
      });
    } catch (err) {
      // Network-level failure: retry, since a transient DNS/TLS blip is common
      // on a home server and is not the caller's problem.
      lastErr = err;
      if (attempt === retries) break;
      await sleep(backoffMs(attempt));
      continue;
    }

    if (res.ok) return (await res.json()) as T;

    const body = await res.text().catch(() => '');
    if (!RETRYABLE.has(res.status) || attempt === retries) {
      throw new ProviderHttpError(
        `${opts.label ?? 'request'} failed: ${res.status} ${res.statusText}`,
        res.status,
        body.slice(0, 500),
      );
    }

    const retryAfter = Number(res.headers.get('retry-after'));
    await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : backoffMs(attempt));
  }

  throw new ProviderHttpError(
    `${opts.label ?? 'request'} failed after ${retries + 1} attempts: ${String(lastErr)}`,
    0,
    '',
  );
}

function backoffMs(attempt: number): number {
  // 1s, 2s, 4s ... with jitter so parallel syncs don't retry in lockstep.
  return 2 ** attempt * 1000 + Math.floor(Math.random() * 400);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function formUrlEncoded(params: Record<string, string | undefined>): string {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) usp.set(k, v);
  return usp.toString();
}
