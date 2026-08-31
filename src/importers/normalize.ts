/**
 * Pure normalisation helpers shared by the importers.
 *
 * Kept free of any database or environment import so they can be reasoned
 * about - and tested - in isolation. Everything here is a total function of its
 * input.
 */

/** "HDL Cholesterol" -> "hdl_cholesterol" */
export function analyteKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** "Bench Press (Barbell)" -> "bench press barbell", for stable grouping. */
export function exerciseKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Parse a lab reference range into bounds.
 *
 * Handles "70 - 99", "70–99", "3.5 to 5.5", "<100" and ">40". Qualitative
 * ranges ("Negative", "Non-reactive") yield no bounds rather than a guess.
 */
export function parseRefRange(text: string | undefined): { low?: number; high?: number } {
  if (!text) return {};
  const t = text.trim();

  const between = /(-?\d+(?:\.\d+)?)\s*(?:[-–—]|to)\s*(-?\d+(?:\.\d+)?)/i.exec(t);
  if (between) return { low: Number(between[1]), high: Number(between[2]) };

  const lessThan = /^[<≤]\s*(-?\d+(?:\.\d+)?)/.exec(t);
  if (lessThan) return { high: Number(lessThan[1]) };

  const greaterThan = /^[>≥]\s*(-?\d+(?:\.\d+)?)/.exec(t);
  if (greaterThan) return { low: Number(greaterThan[1]) };

  return {};
}
