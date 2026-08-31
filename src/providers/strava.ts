import { env } from '@/lib/env';
import { metresToMiles, secToMin, round } from '@/lib/units';
import type { PointInput } from '@/metrics/write';
import { httpJson, formUrlEncoded } from './http';
import type { OAuthTokens, Provider, SyncResult, WorkoutInput } from './types';
import { localDay } from '@/metrics/write';

/**
 * Strava API v3.
 *
 * Rate limits are 100 requests / 15 min and 1000 / day per athlete, and access
 * tokens expire after six hours, so refresh is routine rather than rare. The
 * activity list is paginated and ordered newest-first when filtered by `after`.
 *
 * Docs: https://developers.strava.com/docs/reference/
 */

const AUTHORIZE_URL = 'https://www.strava.com/oauth/authorize';
const TOKEN_URL = 'https://www.strava.com/oauth/token';
const API = 'https://www.strava.com/api/v3';

const SCOPES = ['read', 'activity:read_all', 'profile:read_all'];

interface StravaActivity {
  id: number;
  name: string;
  type: string;
  sport_type: string;
  start_date: string;
  start_date_local: string;
  elapsed_time: number;
  moving_time: number;
  distance: number;
  total_elevation_gain: number;
  average_heartrate?: number;
  max_heartrate?: number;
  calories?: number;
  suffer_score?: number;
  average_watts?: number;
  weighted_average_watts?: number;
}

export const strava: Provider = {
  id: 'strava',
  label: 'Strava',
  note: 'Runs, rides, swims and any other activity, with duration, distance, HR and relative effort.',
  scopes: SCOPES,

  authorizeUrl(state, redirectUri) {
    const cfg = env.oauth('strava');
    if (!cfg) throw new Error('STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET are not set.');
    const qs = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      approval_prompt: 'auto',
      scope: SCOPES.join(','),
      state,
    });
    return `${AUTHORIZE_URL}?${qs.toString()}`;
  },

  async exchangeCode(code) {
    const cfg = env.oauth('strava');
    if (!cfg) throw new Error('Strava is not configured.');
    const res = await httpJson<{
      access_token: string; refresh_token: string; expires_at: number; athlete?: { id: number };
    }>(
      TOKEN_URL,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: formUrlEncoded({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          code,
          grant_type: 'authorization_code',
        }),
      },
      { label: 'strava token exchange' },
    );
    return {
      accessToken: res.access_token,
      refreshToken: res.refresh_token,
      // Strava reports an absolute epoch, not a duration.
      expiresIn: Math.max(0, res.expires_at - Math.floor(Date.now() / 1000)),
      externalUserId: res.athlete?.id ? String(res.athlete.id) : undefined,
    };
  },

  async refresh(refreshToken) {
    const cfg = env.oauth('strava');
    if (!cfg) throw new Error('Strava is not configured.');
    const res = await httpJson<{ access_token: string; refresh_token: string; expires_at: number }>(
      TOKEN_URL,
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: formUrlEncoded({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      },
      { label: 'strava token refresh' },
    );
    return {
      accessToken: res.access_token,
      refreshToken: res.refresh_token,
      expiresIn: Math.max(0, res.expires_at - Math.floor(Date.now() / 1000)),
    };
  },

  async fetchRange(token, since, until, timeZone): Promise<SyncResult> {
    const points: PointInput[] = [];
    const workouts: WorkoutInput[] = [];

    const after = Math.floor(since.getTime() / 1000);
    const before = Math.floor(until.getTime() / 1000);

    // Page until short read. Capped to stay well inside the 15-minute limit;
    // a first-run backfill that hits the cap resumes on the next sync because
    // the watermark only advances over what was actually fetched.
    const PER_PAGE = 100;
    const MAX_PAGES = 20;

    for (let page = 1; page <= MAX_PAGES; page++) {
      const qs = new URLSearchParams({
        after: String(after),
        before: String(before),
        page: String(page),
        per_page: String(PER_PAGE),
      });
      const batch = await httpJson<StravaActivity[]>(
        `${API}/athlete/activities?${qs.toString()}`,
        { headers: { authorization: `Bearer ${token}` } },
        { label: 'strava activities' },
      );
      if (!Array.isArray(batch) || batch.length === 0) break;

      for (const a of batch) {
        const startedAt = new Date(a.start_date);
        // start_date_local is the athlete's wall clock with a Z suffix, so its
        // date part is the local day without needing the athlete's timezone.
        const day = a.start_date_local?.slice(0, 10) || localDay(startedAt, timeZone);
        const kind = normaliseSportType(a.sport_type || a.type);

        workouts.push({
          source: 'strava',
          externalId: String(a.id),
          startedAt,
          day,
          kind,
          name: a.name,
          durationSec: a.moving_time || a.elapsed_time,
          distanceM: a.distance,
          elevationGainM: a.total_elevation_gain,
          avgHr: a.average_heartrate ? Math.round(a.average_heartrate) : undefined,
          maxHr: a.max_heartrate ? Math.round(a.max_heartrate) : undefined,
          calories: a.calories ? Math.round(a.calories) : undefined,
          load: a.suffer_score,
          loadKind: a.suffer_score != null ? 'strava_relative_effort' : undefined,
          raw: { sport_type: a.sport_type, average_watts: a.average_watts },
        });

        const movingMin = round(secToMin(a.moving_time || a.elapsed_time), 1);
        if (movingMin > 0) {
          points.push({
            metricKey: 'activity.workout_duration',
            occurredAt: startedAt,
            day,
            value: movingMin,
            source: 'strava',
            externalId: String(a.id),
            meta: { kind, name: a.name },
          });
        }
        if (a.distance > 0) {
          points.push({
            metricKey: 'activity.workout_distance',
            occurredAt: startedAt,
            day,
            value: round(metresToMiles(a.distance), 3),
            source: 'strava',
            externalId: String(a.id),
            meta: { kind },
          });
        }
        if (a.suffer_score != null) {
          points.push({
            metricKey: 'activity.training_load',
            occurredAt: startedAt,
            day,
            value: a.suffer_score,
            source: 'strava',
            externalId: String(a.id),
            meta: { kind, loadKind: 'strava_relative_effort' },
          });
        }
      }

      if (batch.length < PER_PAGE) break;
    }

    return { points, workouts };
  },
};

function normaliseSportType(sportType: string): string {
  const s = (sportType || '').toLowerCase();
  if (s.includes('run')) return 'run';
  if (s.includes('ride') || s.includes('bike') || s.includes('cycl')) return 'ride';
  if (s.includes('swim')) return 'swim';
  if (s.includes('walk') || s.includes('hike')) return 'walk';
  if (s.includes('weight') || s.includes('workout')) return 'strength';
  if (s.includes('row')) return 'row';
  return s.replace(/\s+/g, '_') || 'other';
}
