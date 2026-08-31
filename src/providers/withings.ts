import { env } from '@/lib/env';
import { kgToLb, round } from '@/lib/units';
import type { PointInput } from '@/metrics/write';
import { httpJson, formUrlEncoded, ProviderHttpError } from './http';
import type { OAuthTokens, Provider, SyncResult } from './types';

/**
 * Withings Health Data API.
 *
 * Withings is not a plain OAuth2 provider and trips up generic clients:
 *  - Every call is a POST with an `action` parameter, including token requests.
 *  - Responses are wrapped as {status, body}. HTTP 200 with status != 0 is an
 *    error, so success must be checked on the envelope, not the status code.
 *  - Refresh tokens rotate: each refresh returns a new one and invalidates the
 *    old, so the new refresh token must be persisted or the connection dies.
 *  - Measurements are integer `value` plus a base-10 `unit` exponent; the real
 *    number is value * 10^unit.
 *
 * Docs: https://developer.withings.com/api-reference/
 */

const AUTHORIZE_URL = 'https://account.withings.com/oauth2_user/authorize2';
const TOKEN_URL = 'https://wbsapi.withings.net/v2/oauth2';
const MEASURE_URL = 'https://wbsapi.withings.net/measure';

const SCOPES = ['user.metrics'];

/** meastype codes from the Measure API. */
const MEASTYPE = {
  weightKg: 1,
  fatMassKg: 8,
  fatRatioPct: 6,
  boneMassKg: 88,
  muscleMassKg: 76,
  hydrationKg: 77,
} as const;

const METRIC_FOR_MEASTYPE: Record<number, { key: string; convert: (n: number) => number }> = {
  [MEASTYPE.weightKg]: { key: 'body.weight', convert: (n) => round(kgToLb(n), 2) },
  [MEASTYPE.fatRatioPct]: { key: 'body.fat_pct', convert: (n) => round(n, 2) },
  [MEASTYPE.muscleMassKg]: { key: 'body.muscle_mass', convert: (n) => round(kgToLb(n), 2) },
  [MEASTYPE.boneMassKg]: { key: 'body.bone_mass', convert: (n) => round(kgToLb(n), 2) },
  [MEASTYPE.hydrationKg]: { key: 'body.hydration', convert: (n) => round(kgToLb(n), 2) },
  [MEASTYPE.fatMassKg]: { key: 'body.fat_mass_kg_internal', convert: (n) => n },
};

interface WithingsEnvelope<T> {
  status: number;
  body?: T;
  error?: string;
}

/** POST to Withings and unwrap the {status, body} envelope. */
async function withingsPost<T>(url: string, params: Record<string, string | undefined>, token?: string, label = 'withings'): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded' };
  if (token) headers.authorization = `Bearer ${token}`;

  const res = await httpJson<WithingsEnvelope<T>>(
    url,
    { method: 'POST', headers, body: formUrlEncoded(params) },
    { label },
  );

  if (res.status !== 0) {
    // 401 in the envelope means the grant is stale; surface it as a real 401 so
    // the sync runner marks the connection needs_reauth instead of retrying.
    const isAuth = res.status === 401 || res.status === 601;
    throw new ProviderHttpError(
      `${label} returned status ${res.status}: ${res.error ?? 'unknown error'}`,
      isAuth ? 401 : 502,
      JSON.stringify(res).slice(0, 500),
    );
  }
  if (!res.body) throw new ProviderHttpError(`${label} returned an empty body`, 502, '');
  return res.body;
}

interface MeasureGroup {
  grpid: number;
  date: number; // unix seconds
  category: number; // 1 = real measurement, 2 = user objective
  measures: { value: number; type: number; unit: number }[];
}

export const withings: Provider = {
  id: 'withings',
  label: 'Withings',
  note: 'Weight, body fat, muscle, bone mass and hydration from the scale.',
  scopes: SCOPES,

  authorizeUrl(state, redirectUri) {
    const cfg = env.oauth('withings');
    if (!cfg) throw new Error('WITHINGS_CLIENT_ID / WITHINGS_CLIENT_SECRET are not set.');
    const qs = new URLSearchParams({
      response_type: 'code',
      client_id: cfg.clientId,
      redirect_uri: redirectUri,
      scope: SCOPES.join(','),
      state,
    });
    return `${AUTHORIZE_URL}?${qs.toString()}`;
  },

  async exchangeCode(code, redirectUri) {
    const cfg = env.oauth('withings');
    if (!cfg) throw new Error('Withings is not configured.');
    const body = await withingsPost<{
      access_token: string; refresh_token: string; expires_in: number; scope: string; userid: string | number;
    }>(
      TOKEN_URL,
      {
        action: 'requesttoken',
        grant_type: 'authorization_code',
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        redirect_uri: redirectUri,
      },
      undefined,
      'withings token exchange',
    );
    return {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
      expiresIn: body.expires_in,
      scope: body.scope,
      externalUserId: String(body.userid),
    };
  },

  async refresh(refreshToken) {
    const cfg = env.oauth('withings');
    if (!cfg) throw new Error('Withings is not configured.');
    const body = await withingsPost<{
      access_token: string; refresh_token: string; expires_in: number; scope: string; userid: string | number;
    }>(
      TOKEN_URL,
      {
        action: 'requesttoken',
        grant_type: 'refresh_token',
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: refreshToken,
      },
      undefined,
      'withings token refresh',
    );
    // The returned refresh_token replaces the one just used - persisting it is
    // not optional.
    return {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
      expiresIn: body.expires_in,
      scope: body.scope,
      externalUserId: String(body.userid),
    };
  },

  async fetchRange(token, since, until): Promise<SyncResult> {
    const body = await withingsPost<{ measuregrps: MeasureGroup[] }>(
      MEASURE_URL,
      {
        action: 'getmeas',
        meastypes: Object.values(MEASTYPE).join(','),
        category: '1', // real measurements only, not user-set objectives
        startdate: String(Math.floor(since.getTime() / 1000)),
        enddate: String(Math.floor(until.getTime() / 1000)),
      },
      token,
      'withings getmeas',
    );

    const points: PointInput[] = [];

    for (const grp of body.measuregrps ?? []) {
      if (grp.category !== 1) continue;
      const at = new Date(grp.date * 1000);

      // Fat mass and weight together give lean mass, which Withings does not
      // report directly. Collect this group's raw values first.
      const raw = new Map<number, number>();
      for (const m of grp.measures) raw.set(m.type, m.value * 10 ** m.unit);

      for (const [type, value] of raw) {
        const mapping = METRIC_FOR_MEASTYPE[type];
        if (!mapping || mapping.key.endsWith('_internal')) continue;
        points.push({
          metricKey: mapping.key,
          occurredAt: at,
          value: mapping.convert(value),
          source: 'withings',
          externalId: String(grp.grpid),
        });
      }

      const weightKg = raw.get(MEASTYPE.weightKg);
      const fatMassKg = raw.get(MEASTYPE.fatMassKg);
      if (weightKg != null && fatMassKg != null) {
        points.push({
          metricKey: 'body.lean_mass',
          occurredAt: at,
          value: round(kgToLb(weightKg - fatMassKg), 2),
          source: 'withings',
          externalId: String(grp.grpid),
        });
      }
    }

    return { points, workouts: [] };
  },
};
