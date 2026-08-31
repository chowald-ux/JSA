import { env } from '@/lib/env';
import { writePoints, type PointInput } from '@/metrics/write';
import { parseCsv, resolveColumns, num, str, parseDay, parseInstant, type ImportReport } from './csv';

/**
 * MacroFactor nutrition export.
 *
 * MacroFactor has no public API; data comes out through More -> Data
 * Management -> Data Export, which emails a bundle of CSVs. This importer takes
 * the nutrition/daily-totals sheet from that bundle.
 *
 * Column names differ between the "granular" and summary exports and across app
 * versions, so fields are matched by alias rather than position.
 */

const SPEC = {
  date: { aliases: ['date', 'day', 'log date', 'entry date'], required: true },
  calories: { aliases: ['calories', 'energy', 'kcal', 'total calories', 'energy (kcal)'] },
  protein: { aliases: ['protein', 'protein (g)', 'total protein'] },
  carbs: { aliases: ['carbs', 'carbohydrate', 'carbohydrates', 'carbs (g)', 'total carbs', 'net carbs'] },
  fat: { aliases: ['fat', 'fats', 'fat (g)', 'total fat'] },
  fiber: { aliases: ['fiber', 'fibre', 'fiber (g)', 'dietary fiber'] },
  sugar: { aliases: ['sugar', 'sugars', 'sugar (g)'] },
  sodium: { aliases: ['sodium', 'sodium (mg)'] },
  water: { aliases: ['water', 'water (oz)', 'water intake'] },
  weight: { aliases: ['weight', 'scale weight', 'body weight', 'weight (lb)', 'weight (kg)'] },
  expenditure: { aliases: ['expenditure', 'tdee', 'estimated expenditure', 'energy expenditure'] },
} as const;

const METRIC_BY_FIELD: Record<string, string> = {
  calories: 'nutrition.calories',
  protein: 'nutrition.protein',
  carbs: 'nutrition.carbs',
  fat: 'nutrition.fat',
  fiber: 'nutrition.fiber',
  sugar: 'nutrition.sugar',
  sodium: 'nutrition.sodium',
  water: 'nutrition.water',
  expenditure: 'nutrition.expenditure',
};

export async function importMacroFactor(csvText: string): Promise<ImportReport> {
  const { headers, rows } = parseCsv(csvText);
  const res = resolveColumns(headers, SPEC);
  const warnings: string[] = [];

  if (res.missingRequired.length > 0) {
    throw new Error(
      `This does not look like a MacroFactor nutrition export - no date column found. ` +
        `Headers seen: ${headers.join(', ') || '(none)'}`,
    );
  }

  const nutritionFields = Object.keys(METRIC_BY_FIELD).filter((f) => res.matched[f]);
  if (nutritionFields.length === 0) {
    throw new Error(
      `Found a date column but no nutrition columns. Headers seen: ${headers.join(', ')}`,
    );
  }

  // Weight lives in the MacroFactor export too, but Withings is the better
  // source when it is connected. Import it as its own source so the two do not
  // fight over the same dedupe key; the dashboard prefers whichever is present.
  const weightHeader = res.matched.weight;
  const weightIsKg = weightHeader ? /kg/i.test(weightHeader) : false;

  const points: PointInput[] = [];
  let skipped = 0;

  for (const row of rows) {
    const day = parseDay(str(row, res.matched.date));
    if (!day) {
      skipped++;
      continue;
    }
    const occurredAt = parseInstant(str(row, res.matched.date), day);
    if (!occurredAt) {
      skipped++;
      continue;
    }

    let wroteAny = false;
    for (const field of nutritionFields) {
      const value = num(row, res.matched[field]);
      if (value === undefined) continue;
      const metricKey = METRIC_BY_FIELD[field];
      if (!metricKey) continue;
      points.push({ metricKey, occurredAt, day, value, source: 'macrofactor' });
      wroteAny = true;
    }

    if (weightHeader) {
      const w = num(row, weightHeader);
      if (w !== undefined && w > 0) {
        points.push({
          metricKey: 'body.weight',
          occurredAt,
          day,
          value: weightIsKg ? w * 2.2046226218 : w,
          source: 'macrofactor',
          meta: { originalUnit: weightIsKg ? 'kg' : 'lb' },
        });
        wroteAny = true;
      }
    }

    if (!wroteAny) skipped++;
  }

  if (res.unusedHeaders.length > 0) {
    warnings.push(`Ignored ${res.unusedHeaders.length} unrecognised column(s): ${res.unusedHeaders.slice(0, 12).join(', ')}`);
  }
  if (!weightHeader) warnings.push('No weight column found; weight will come from Withings only.');

  const written = await writePoints(points, env.timezone);

  return {
    rowsRead: rows.length,
    rowsWritten: written,
    rowsSkipped: skipped,
    warnings,
    matchedColumns: res.matched,
  };
}
