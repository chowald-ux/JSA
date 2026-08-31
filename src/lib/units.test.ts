import { describe, expect, it } from 'vitest';
import { kgToLb, lbToKg, metresToMiles, round, secToHours, secToMin } from './units';

describe('unit conversion', () => {
  it('converts kg to lb', () => expect(kgToLb(100)).toBeCloseTo(220.462, 3));
  it('round-trips weight', () => expect(lbToKg(kgToLb(82.5))).toBeCloseTo(82.5, 9));
  it('converts seconds to hours', () => expect(secToHours(27000)).toBe(7.5));
  it('converts seconds to minutes', () => expect(secToMin(90)).toBe(1.5));
  it('converts metres to miles', () => expect(metresToMiles(1609.344)).toBeCloseTo(1, 6));
});

describe('round', () => {
  it('rounds to the requested precision', () => expect(round(1.23456, 2)).toBe(1.23));
  it('handles the classic float edge case', () => expect(round(1.005, 2)).toBe(1.01));
  it('leaves integers alone', () => expect(round(5, 2)).toBe(5));
});
