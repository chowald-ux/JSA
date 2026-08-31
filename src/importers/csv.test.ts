import { describe, expect, it } from 'vitest';
import { normaliseHeader, num, parseCsv, parseDay, parseInstant, resolveColumns } from './csv';
import { analyteKey, exerciseKey, parseRefRange } from './normalize';

describe('header normalisation', () => {
  it('ignores case, spaces and punctuation', () => {
    expect(normaliseHeader('Total Fat (g)')).toBe('totalfatg');
    expect(normaliseHeader('total_fat_g')).toBe('totalfatg');
    expect(normaliseHeader('  TOTAL FAT (G)  ')).toBe('totalfatg');
  });
});

describe('resolveColumns', () => {
  const spec = {
    date: { aliases: ['date', 'day'], required: true },
    protein: { aliases: ['protein', 'protein (g)'] },
    missing: { aliases: ['nope'], required: true },
  };

  it('matches aliases regardless of formatting', () => {
    const r = resolveColumns(['Date', 'Protein (g)', 'Notes'], spec);
    expect(r.matched.date).toBe('Date');
    expect(r.matched.protein).toBe('Protein (g)');
  });

  it('reports required fields it could not find', () => {
    const r = resolveColumns(['Date'], spec);
    expect(r.missingRequired).toContain('missing');
  });

  it('reports headers it did not use, so an import can explain itself', () => {
    const r = resolveColumns(['Date', 'Protein', 'Mystery'], spec);
    expect(r.unusedHeaders).toEqual(['Mystery']);
  });
});

describe('num', () => {
  const row = { a: '1,234.5', b: '', c: 'n/a', d: '-12.5 lb', e: 'abc', f: '0' };
  it('strips separators and units', () => expect(num(row, 'a')).toBe(1234.5));
  it('keeps negatives', () => expect(num(row, 'd')).toBe(-12.5));
  it('treats zero as a real value, not missing', () => expect(num(row, 'f')).toBe(0));
  it('returns undefined for blanks and non-numbers', () => {
    expect(num(row, 'b')).toBeUndefined();
    expect(num(row, 'c')).toBeUndefined();
    expect(num(row, 'e')).toBeUndefined();
    expect(num(row, undefined)).toBeUndefined();
  });
});

describe('parseDay', () => {
  it('reads ISO dates', () => expect(parseDay('2026-03-14')).toBe('2026-03-14'));
  it('reads ISO datetimes', () => expect(parseDay('2026-03-14T08:30:00Z')).toBe('2026-03-14'));
  it('reads US slash dates', () => expect(parseDay('3/14/2026')).toBe('2026-03-14'));
  it('pads single digits', () => expect(parseDay('1/2/2026')).toBe('2026-01-02'));
  it('expands two-digit years', () => expect(parseDay('3/14/26')).toBe('2026-03-14'));
  it('detects day-first when the first field cannot be a month', () => {
    expect(parseDay('14/3/2026')).toBe('2026-03-14');
  });
  it('returns undefined for junk', () => expect(parseDay('not a date')).toBeUndefined());
});

describe('parseInstant', () => {
  it('anchors a bare date to midday so it cannot slide a day under a tz offset', () => {
    expect(parseInstant('2026-03-14')?.toISOString()).toBe('2026-03-14T12:00:00.000Z');
  });
  it('keeps a real time when the cell has one', () => {
    expect(parseInstant('2026-03-14T23:15:00Z')?.toISOString()).toBe('2026-03-14T23:15:00.000Z');
  });
});

describe('parseCsv', () => {
  it('strips a BOM so the first header is not corrupted', () => {
    const { headers } = parseCsv('﻿Date,Weight\n2026-01-01,180\n');
    expect(headers[0]).toBe('Date');
  });
  it('tolerates ragged rows', () => {
    const { rows } = parseCsv('a,b,c\n1,2\n1,2,3,4\n');
    expect(rows).toHaveLength(2);
  });
});

describe('parseRefRange', () => {
  it('reads a two-sided range', () => expect(parseRefRange('70 - 99')).toEqual({ low: 70, high: 99 }));
  it('reads an en-dash range', () => expect(parseRefRange('70–99')).toEqual({ low: 70, high: 99 }));
  it('reads "to" ranges', () => expect(parseRefRange('3.5 to 5.5')).toEqual({ low: 3.5, high: 5.5 }));
  it('reads a ceiling', () => expect(parseRefRange('<100')).toEqual({ high: 100 }));
  it('reads a floor', () => expect(parseRefRange('>40')).toEqual({ low: 40 }));
  it('returns empty for qualitative ranges', () => expect(parseRefRange('Negative')).toEqual({}));
});

describe('key normalisation', () => {
  it('normalises analyte names', () => expect(analyteKey('HDL Cholesterol')).toBe('hdl_cholesterol'));
  it('normalises exercise names', () => expect(exerciseKey('Bench Press (Barbell)')).toBe('bench press barbell'));
  it('groups case variants of the same movement', () => {
    expect(exerciseKey('BENCH PRESS')).toBe(exerciseKey('bench press'));
  });
});
