import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { imports } from '@/db/schema';
import { importMacroFactor } from './macrofactor';
import { importStrengthLog } from './strength';
import { importTrainingPeaks } from './trainingpeaks';
import { importBloodwork } from './bloodwork';
import type { ImportReport } from './csv';

export type ImportKind = 'macrofactor' | 'strength' | 'trainingpeaks' | 'bloodwork';

export const IMPORT_KINDS: { kind: ImportKind; label: string; help: string }[] = [
  {
    kind: 'macrofactor',
    label: 'MacroFactor nutrition',
    help: 'In MacroFactor: More -> Data Management -> Data Export. Upload the nutrition/daily totals CSV from the emailed bundle.',
  },
  {
    kind: 'strength',
    label: 'Strength log',
    help: 'A CSV with one row per set: date, exercise, reps, weight. Works with Fit Records, FitNotes, Strong and Hevy exports.',
  },
  {
    kind: 'trainingpeaks',
    label: 'TrainingPeaks workouts',
    help: 'Export your workouts from the TrainingPeaks web app. Their API is partner-only, so this is the supported route.',
  },
  {
    kind: 'bloodwork',
    label: 'Bloodwork',
    help: 'One row per result: date, test, value, unit, reference range. Type it up from your lab report or paste a portal export.',
  },
];

export function hashFile(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export interface RunImportResult extends ImportReport {
  duplicateOf?: string;
}

/**
 * Run an import and record it.
 *
 * A file hash is kept so re-uploading the identical file is reported rather
 * than silently redone. It is not blocked - every importer is idempotent, so
 * re-running is harmless and is sometimes what you want after a schema change.
 */
export async function runImport(
  kind: ImportKind,
  fileName: string,
  content: string,
): Promise<RunImportResult> {
  const fileHash = hashFile(content);
  const [prior] = await db.select().from(imports).where(eq(imports.fileHash, fileHash)).limit(1);

  let report: ImportReport;
  switch (kind) {
    case 'macrofactor':
      report = await importMacroFactor(content);
      break;
    case 'strength':
      report = await importStrengthLog(content, fileName);
      break;
    case 'trainingpeaks':
      report = await importTrainingPeaks(content);
      break;
    case 'bloodwork':
      report = await importBloodwork(content, fileName);
      break;
    default: {
      const exhaustive: never = kind;
      throw new Error(`Unknown import kind: ${String(exhaustive)}`);
    }
  }

  await db.insert(imports).values({
    kind,
    fileName,
    fileHash,
    rowsRead: report.rowsRead,
    rowsWritten: report.rowsWritten,
    rowsSkipped: report.rowsSkipped,
    warnings: report.warnings,
  });

  return {
    ...report,
    duplicateOf: prior ? prior.createdAt.toISOString() : undefined,
  };
}
