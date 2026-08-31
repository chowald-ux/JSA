import { oura } from './oura';
import { withings } from './withings';
import { strava } from './strava';
import type { Provider, ProviderId } from './types';
import { env } from '@/lib/env';

export const PROVIDERS: Record<ProviderId, Provider> = { oura, withings, strava };

export const PROVIDER_LIST: Provider[] = [oura, withings, strava];

export function getProvider(id: string): Provider | undefined {
  return PROVIDERS[id as ProviderId];
}

export function isConfigured(id: ProviderId): boolean {
  return env.oauth(id) !== null;
}

/** The redirect URI registered with each provider. Must match exactly. */
export function redirectUriFor(id: ProviderId): string {
  return `${env.appUrl}/api/connect/${id}/callback`;
}
