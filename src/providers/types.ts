import type { PointInput } from '@/metrics/write';

export type ProviderId = 'oura' | 'withings' | 'strava';

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  /** Seconds until the access token expires, as reported by the provider. */
  expiresIn?: number;
  scope?: string;
  externalUserId?: string;
}

export interface WorkoutInput {
  source: string;
  externalId: string;
  startedAt: Date;
  day: string;
  kind: string;
  name?: string;
  durationSec?: number;
  distanceM?: number;
  elevationGainM?: number;
  avgHr?: number;
  maxHr?: number;
  calories?: number;
  load?: number;
  loadKind?: string;
  raw?: Record<string, unknown>;
}

export interface SyncResult {
  points: PointInput[];
  workouts: WorkoutInput[];
}

export interface Provider {
  id: ProviderId;
  label: string;
  /** Human-readable note shown on the connections page. */
  note: string;
  scopes: string[];
  authorizeUrl(state: string, redirectUri: string): string;
  exchangeCode(code: string, redirectUri: string): Promise<OAuthTokens>;
  refresh(refreshToken: string): Promise<OAuthTokens>;
  /**
   * Pull everything in [since, until]. Implementations should tolerate being
   * handed a window they have already covered - writes are upserts.
   */
  fetchRange(accessToken: string, since: Date, until: Date, timeZone: string): Promise<SyncResult>;
}
