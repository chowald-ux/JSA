/**
 * Unit conversion at the ingest boundary.
 *
 * Points are stored in the unit the catalog declares for that metric, so
 * everything downstream (goals, alerts, charts) compares like with like without
 * carrying a unit around. Providers report in their own units - Withings in kg,
 * Oura in seconds, Strava in metres - so conversion happens once, here, where
 * the provider's unit is still obvious.
 */

export const KG_TO_LB = 2.2046226218;
export const M_TO_MI = 0.000621371192;
export const M_TO_FT = 3.280839895;

export const kgToLb = (kg: number) => kg * KG_TO_LB;
export const lbToKg = (lb: number) => lb / KG_TO_LB;
export const secToHours = (s: number) => s / 3600;
export const secToMin = (s: number) => s / 60;
export const metresToMiles = (m: number) => m * M_TO_MI;
export const metresToFeet = (m: number) => m * M_TO_FT;

/** Round to a fixed number of decimals without float drift in the last place. */
export function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}
