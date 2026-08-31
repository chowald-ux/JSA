import { db } from '@/db';
import { labPanels, labResults } from '@/db/schema';
import { env } from '@/lib/env';
import { labMetricKey } from '@/metrics/catalog';
import { writePoints, type PointInput } from '@/metrics/write';
import { parseCsv, resolveColumns, num, str, parseDay, type ImportReport } from './csv';
import { analyteKey, parseRefRange } from './normalize';

/**
 * Bloodwork import.
 *
 * Labs do not share an export format, and most hand you a PDF rather than data.
 * So this takes a simple CSV you can type up or paste from a portal export:
 * one row per analyte, with the draw date, the analyte name, the value, and
 * ideally the unit and reference range.
 *
 * Reference ranges are stored per result rather than per analyte because labs
 * differ and revise them; keeping the range you were actually given is what
 * makes an old result still interpretable years later.
 */

const SPEC = {
  date: { aliases: ['date', 'draw date', 'collected', 'collection date', 'drawn on', 'result date'], required: true },
  analyte: { aliases: ['test', 'analyte', 'marker', 'name', 'test name', 'component'], required: true },
  value: { aliases: ['value', 'result', 'result value', 'observation'], required: true },
  unit: { aliases: ['unit', 'units', 'uom'] },
  refLow: { aliases: ['ref low', 'reference low', 'low', 'min', 'range low'] },
  refHigh: { aliases: ['ref high', 'reference high', 'high', 'max', 'range high'] },
  refRange: { aliases: ['reference range', 'ref range', 'range', 'normal range'] },
  flag: { aliases: ['flag', 'abnormal flag', 'status', 'indicator'] },
  lab: { aliases: ['lab', 'laboratory', 'performed by', 'facility'] },
  panel: { aliases: ['panel', 'panel name', 'test panel', 'order'] },
} as const;

export { analyteKey, parseRefRange };

export async function importBloodwork(csvText: string, fileName: string): Promise<ImportReport> {
  const { headers, rows } = parseCsv(csvText);
  const res = resolveColumns(headers, SPEC);
  const warnings: string[] = [];

  if (res.missingRequired.length > 0) {
    throw new Error(
      `Not a usable bloodwork file - missing ${res.missingRequired.join(', ')}. ` +
        `Expected one row per result with columns like: Date, Test, Value, Unit, Reference Range. ` +
        `Headers seen: ${headers.join(', ') || '(none)'}`,
    );
  }

  // Group by draw date: one panel per date in the file.
  const byDate = new Map<string, typeof rows>();
  let skipped = 0;

  for (const row of rows) {
    const day = parseDay(str(row, res.matched.date));
    if (!day) {
      skipped++;
      continue;
    }
    const bucket = byDate.get(day);
    if (bucket) bucket.push(row);
    else byDate.set(day, [row]);
  }

  if (byDate.size === 0) throw new Error('No rows with a parseable draw date.');

  const points: PointInput[] = [];
  let written = 0;

  for (const [day, dayRows] of byDate) {
    const first = dayRows[0];
    const [panel] = await db
      .insert(labPanels)
      .values({
        drawnOn: day,
        lab: first ? (str(first, res.matched.lab) ?? null) : null,
        panelName: first ? (str(first, res.matched.panel) ?? null) : null,
        sourceFile: fileName,
      })
      .returning({ id: labPanels.id });

    if (!panel) continue;

    for (const row of dayRows) {
      const analyte = str(row, res.matched.analyte);
      if (!analyte) {
        skipped++;
        continue;
      }

      const valueText = str(row, res.matched.value);
      const value = num(row, res.matched.value);

      let low = num(row, res.matched.refLow);
      let high = num(row, res.matched.refHigh);
      if (low === undefined && high === undefined) {
        const parsed = parseRefRange(str(row, res.matched.refRange));
        low = parsed.low;
        high = parsed.high;
      }

      // Derive the flag when the lab did not give one but a range is present.
      let flag = str(row, res.matched.flag)?.toLowerCase();
      if (!flag && value !== undefined) {
        if (low !== undefined && value < low) flag = 'low';
        else if (high !== undefined && value > high) flag = 'high';
        else if (low !== undefined || high !== undefined) flag = 'normal';
      }

      const key = analyteKey(analyte);

      await db.insert(labResults).values({
        panelId: panel.id,
        analyte,
        analyteKey: key,
        value: value != null ? String(value) : null,
        valueText: valueText ?? null,
        unit: str(row, res.matched.unit) ?? null,
        refLow: low != null ? String(low) : null,
        refHigh: high != null ? String(high) : null,
        flag: flag ?? null,
      });
      written++;

      // Numeric results also become metric points so bloodwork trends on the
      // same charts and can drive alerts like everything else.
      if (value !== undefined) {
        points.push({
          metricKey: labMetricKey(key),
          occurredAt: new Date(`${day}T12:00:00Z`),
          day,
          value,
          unit: str(row, res.matched.unit) ?? '',
          source: 'bloodwork',
          externalId: `${day}:${key}`,
          meta: { analyte, refLow: low, refHigh: high, flag },
        });
      }
    }
  }

  await writePoints(points, env.timezone);

  if (res.unusedHeaders.length > 0) {
    warnings.push(`Ignored column(s): ${res.unusedHeaders.slice(0, 12).join(', ')}`);
  }
  warnings.push(`Created ${byDate.size} panel(s).`);
  warnings.push(
    'Reference ranges are stored exactly as supplied. Results are for your own tracking - interpretation belongs with your physician.',
  );

  return { rowsRead: rows.length, rowsWritten: written, rowsSkipped: skipped, warnings, matchedColumns: res.matched };
}
