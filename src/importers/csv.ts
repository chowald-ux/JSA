import { parse } from 'csv-parse/sync';

/**
 * CSV plumbing shared by every importer.
 *
 * Export formats from consumer health apps are not stable: columns get renamed
 * between releases, localised, or reordered, and none of these vendors publish
 * a schema. So instead of hard-coding column positions, each importer declares
 * a set of *aliases* per field and we resolve them against the actual header
 * row, case- and punctuation-insensitively.
 *
 * The result carries which header satisfied each field and which headers went
 * unused, so a failed import tells you exactly what it saw rather than dying on
 * `undefined`.
 */

export type Row = Record<string, string>;

export interface ParsedCsv {
  headers: string[];
  rows: Row[];
}

export function parseCsv(text: string): ParsedCsv {
  // Strip a UTF-8 BOM; Excel adds one and it corrupts the first header name.
  const clean = text.replace(/^﻿/, '');
  const records = parse(clean, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    trim: true,
    bom: true,
  }) as Row[];

  const headers = records.length > 0 ? Object.keys(records[0] as Row) : [];
  return { headers, rows: records };
}

/** "Total Fat (g)" -> "totalfatg". Lets aliases ignore case, spaces and units. */
export function normaliseHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export interface FieldSpec {
  /** Any of these header names (normalised) satisfies the field. */
  aliases: readonly string[];
  required?: boolean;
}

export interface Resolution {
  /** field name -> the actual header in the file */
  matched: Record<string, string>;
  missingRequired: string[];
  unusedHeaders: string[];
}

export function resolveColumns(
  headers: string[],
  spec: Readonly<Record<string, FieldSpec>>,
): Resolution {
  const byNormalised = new Map<string, string>();
  for (const h of headers) {
    const n = normaliseHeader(h);
    // First header wins on a duplicate, matching how a reader scans left to right.
    if (!byNormalised.has(n)) byNormalised.set(n, h);
  }

  const matched: Record<string, string> = {};
  const missingRequired: string[] = [];
  const used = new Set<string>();

  for (const [field, fieldSpec] of Object.entries(spec)) {
    let found: string | undefined;
    for (const alias of fieldSpec.aliases) {
      const hit = byNormalised.get(normaliseHeader(alias));
      if (hit) {
        found = hit;
        break;
      }
    }
    if (found) {
      matched[field] = found;
      used.add(found);
    } else if (fieldSpec.required) {
      missingRequired.push(field);
    }
  }

  return {
    matched,
    missingRequired,
    unusedHeaders: headers.filter((h) => !used.has(h)),
  };
}

/** Read a numeric cell, tolerating thousands separators, units and blanks. */
export function num(row: Row, header: string | undefined): number | undefined {
  if (!header) return undefined;
  const cell = row[header];
  if (cell === undefined || cell === null) return undefined;
  const trimmed = String(cell).trim();
  if (trimmed === '' || trimmed === '-' || trimmed.toLowerCase() === 'n/a') return undefined;
  // Keep a leading minus and the decimal point; drop commas, units, currency.
  const cleaned = trimmed.replace(/[^0-9.\-]/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

export function str(row: Row, header: string | undefined): string | undefined {
  if (!header) return undefined;
  const cell = row[header];
  if (cell === undefined) return undefined;
  const t = String(cell).trim();
  return t === '' ? undefined : t;
}

/**
 * Parse a date cell into a YYYY-MM-DD local day string.
 *
 * Handles ISO (2026-03-14), US (3/14/2026) and ISO datetimes. Ambiguous
 * DD/MM vs MM/DD is resolved as US order, which is what these apps emit for a
 * US locale; a day > 12 in the first position is detected and swapped.
 */
export function parseDay(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const v = value.trim();
  if (v === '') return undefined;

  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/.exec(v);
  if (slash) {
    let a = Number(slash[1]);
    let b = Number(slash[2]);
    let year = Number(slash[3]);
    if (year < 100) year += 2000;
    // If the first number cannot be a month, the file is DD/MM.
    if (a > 12 && b <= 12) [a, b] = [b, a];
    return `${year}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
  }

  const d = new Date(v);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return undefined;
}

/**
 * Parse a datetime cell, falling back to midday of the parsed day.
 *
 * Midday rather than midnight so a point cannot slide onto the adjacent
 * calendar day under a timezone offset.
 */
export function parseInstant(value: string | undefined, fallbackDay?: string): Date | undefined {
  if (value) {
    const d = new Date(value.trim());
    if (!Number.isNaN(d.getTime()) && /[T\s]\d{1,2}:\d{2}/.test(value)) return d;
  }
  const day = parseDay(value) ?? fallbackDay;
  return day ? new Date(`${day}T12:00:00Z`) : undefined;
}

export interface ImportReport {
  rowsRead: number;
  rowsWritten: number;
  rowsSkipped: number;
  warnings: string[];
  /** field -> header, so the UI can show what it understood. */
  matchedColumns: Record<string, string>;
}
