import { env } from '@/lib/env';
import { secToHours, secToMin, round } from '@/lib/units';
import type { PointInput } from '@/metrics/write';
import { httpJson, formUrlEncoded } from './http';
import type { OAuthTokens, Provider, SyncResult, WorkoutInput } from './types';

/**
 * Oura Cloud API v2.
 *
 * Two things to know:
 *  - Personal Access Tokens were deprecated in Dec 2025. OAuth2 only.
 *  - The authorize and token endpoints live on different hosts: authorization
 *    codes come from cloud.ouraring.com, tokens and data from api.ouraring.com.
 *
 * Docs: https://cloud.ouraring.com/v2/docs
 *       https://developer.ouraring.com/docs/oauth2/oauth2-authorization-code-grant
 */

const AUTHORIZE_URL = 'https://cloud.ouraring.com/oauth/authorize';
const TOKEN_URL = 'https://api.ouraring.com/oauth/token';
const API = 'https://api.ouraring.com/v2/usercollection';

const SCOPES = ['daily', 'heartrate', 'workout', 'session', 'spo2', 'personal'];

interface OuraPage<T> {
  data: T[];
  next_token: string | null;
}

/** Walk Oura's cursor pagination to the end. */
async function fetchAll<T>(path: string, token: string, params: Record<string, string>): Promise<T[]> {
  const out: T[] = [];
  let nextToken: string | null = null;
  // Bounded so a pathological cursor loop can't spin forever.
  for (let page = 0; page < 50; page++) {
    const qs = new URLSearchParams(params);
    if (nextToken) qs.set('next_token', nextToken);
    const res: OuraPage<T> = await httpJson<OuraPage<T>>(
      `${API}/${path}?${qs.toString()}`,
      { headers: { authorization: `Bearer ${token}` } },
      { label: `oura ${path}` },
    );
    out.push(...(res.data ?? []));
    nextToken = res.next_token;
    if (!nextToken) break;
  }
  return out;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

interface DailySleep { id: string; day: string; score?: number; timestamp: string }
interface DailyReadiness { id: string; day: string; score?: number; temperature_deviation?: number | null; timestamp: string }
interface DailyActivity {
  id: string; day: string; score?: number; steps?: number;
  active_calories?: number; total_calories?: number; timestamp: string;
}
interface DailySpo2 { id: string; day: string; spo2_percentage?: { average?: number } | null }
interface SleepPeriod {
  id: string; day: string; bedtime_start: string; total_sleep_duration?: number;
  deep_sleep_duration?: number; rem_sleep_duration?: number; light_sleep_duration?: number;
  awake_time?: number; latency?: number; efficiency?: number;
  average_hrv?: number | null; lowest_heart_rate?: number | null;
  average_breath?: number | null;
}
interface OuraWorkout {
  id: string; day: string; activity: string; start_datetime: string; end_datetime: string;
  calories?: number | null; distance?: number | null; intensity?: string; label?: string | null;
}

export const oura: Provider = {
  id: 'oura',
  label: 'Oura',
  note: 'Sleep stages, readiness, HRV, resting HR, SpO2, steps and workouts.',
  scopes: SCOPES,

  authorizeUrl(state, redirectUri) {
    const cfg = env.oauth('oura');
    if (!cfg) throw new Error('OURA_CLIENT_ID / OURA_CLIENT_SECRET are not set.');
    const qs = new URLSearchParams({
      response_type: 'code',
      client_id: cfg.clientId,
      redirect_uri: redirectUri,
      scope: SCOPES.join(' '),
      state,
    });
    return `${AUTHORIZE_URL}?${qs.toString()}`;
  },

  async exchangeCode(code, redirectUri) {
    const cfg = env.oauth('oura');
    if (!cfg) throw new Error('Oura is not configured.');
    const res = await httpJson<{ access_token: string; refresh_token?: string; expires_in?: number; scope?: string }>(
      TOKEN_URL,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: formUrlEncoded({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
        }),
      },
      { label: 'oura token exchange' },
    );
    return {
      accessToken: res.access_token,
      refreshToken: res.refresh_token,
      expiresIn: res.expires_in,
      scope: res.scope,
    };
  },

  async refresh(refreshToken) {
    const cfg = env.oauth('oura');
    if (!cfg) throw new Error('Oura is not configured.');
    const res = await httpJson<{ access_token: string; refresh_token?: string; expires_in?: number }>(
      TOKEN_URL,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: formUrlEncoded({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
        }),
      },
      { label: 'oura token refresh' },
    );
    return { accessToken: res.access_token, refreshToken: res.refresh_token, expiresIn: res.expires_in };
  },

  async fetchRange(token, since, until): Promise<SyncResult> {
    const params = { start_date: ymd(since), end_date: ymd(until) };
    const points: PointInput[] = [];
    const workouts: WorkoutInput[] = [];

    const [dailySleep, readiness, activity, spo2, sleepPeriods, ouraWorkouts] = await Promise.all([
      fetchAll<DailySleep>('daily_sleep', token, params),
      fetchAll<DailyReadiness>('daily_readiness', token, params),
      fetchAll<DailyActivity>('daily_activity', token, params),
      fetchAll<DailySpo2>('daily_spo2', token, params),
      fetchAll<SleepPeriod>('sleep', token, params),
      fetchAll<OuraWorkout>('workout', token, params),
    ]);

    const push = (metricKey: string, day: string, at: string | Date, value: number | null | undefined, id: string) => {
      if (value === null || value === undefined || !Number.isFinite(value)) return;
      points.push({
        metricKey,
        day,
        occurredAt: at instanceof Date ? at : new Date(at),
        value,
        source: 'oura',
        externalId: id,
      });
    };

    for (const d of dailySleep) push('sleep.score', d.day, d.timestamp, d.score, d.id);

    for (const r of readiness) {
      push('recovery.readiness', r.day, r.timestamp, r.score, r.id);
      push('recovery.body_temp_delta', r.day, r.timestamp, r.temperature_deviation ?? null, r.id);
    }

    for (const a of activity) {
      push('activity.score', a.day, a.timestamp, a.score, a.id);
      push('activity.steps', a.day, a.timestamp, a.steps, a.id);
      push('activity.calories_active', a.day, a.timestamp, a.active_calories, a.id);
      push('activity.calories_total', a.day, a.timestamp, a.total_calories, a.id);
    }

    for (const s of spo2) {
      const avg = s.spo2_percentage?.average;
      // daily_spo2 carries no timestamp; anchor it to midday of its own day so
      // it lands on the right calendar day in any timezone.
      if (avg != null) push('recovery.spo2', s.day, new Date(`${s.day}T12:00:00Z`), avg, s.id);
    }

    for (const s of sleepPeriods) {
      // Oura labels a sleep period with the day you woke up. `day` is carried
      // through verbatim rather than derived from bedtime_start, which would
      // land a 11pm bedtime on the previous date.
      const at = s.bedtime_start;
      push('sleep.duration', s.day, at, s.total_sleep_duration ? round(secToHours(s.total_sleep_duration), 3) : null, s.id);
      push('sleep.deep', s.day, at, s.deep_sleep_duration ? round(secToHours(s.deep_sleep_duration), 3) : null, s.id);
      push('sleep.rem', s.day, at, s.rem_sleep_duration ? round(secToHours(s.rem_sleep_duration), 3) : null, s.id);
      push('sleep.light', s.day, at, s.light_sleep_duration ? round(secToHours(s.light_sleep_duration), 3) : null, s.id);
      push('sleep.awake', s.day, at, s.awake_time ? round(secToHours(s.awake_time), 3) : null, s.id);
      push('sleep.latency', s.day, at, s.latency ? round(secToMin(s.latency), 1) : null, s.id);
      push('sleep.efficiency', s.day, at, s.efficiency, s.id);
      push('recovery.hrv', s.day, at, s.average_hrv ?? null, s.id);
      push('recovery.resting_hr', s.day, at, s.lowest_heart_rate ?? null, s.id);
      push('recovery.respiratory_rate', s.day, at, s.average_breath ?? null, s.id);
    }

    for (const w of ouraWorkouts) {
      const start = new Date(w.start_datetime);
      const end = new Date(w.end_datetime);
      const durationSec = Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000));
      workouts.push({
        source: 'oura',
        externalId: w.id,
        startedAt: start,
        day: w.day,
        kind: normaliseActivity(w.activity),
        name: w.label ?? w.activity,
        durationSec,
        distanceM: w.distance ?? undefined,
        calories: w.calories ?? undefined,
        raw: { intensity: w.intensity, activity: w.activity },
      });
    }

    return { points, workouts };
  },
};

/** Map Oura's activity strings onto the shared workout kinds. */
function normaliseActivity(activity: string): string {
  const a = activity.toLowerCase();
  if (a.includes('run')) return 'run';
  if (a.includes('cycl') || a.includes('bik')) return 'ride';
  if (a.includes('swim')) return 'swim';
  if (a.includes('walk')) return 'walk';
  if (a.includes('weight') || a.includes('strength')) return 'strength';
  return a.replace(/\s+/g, '_');
}
