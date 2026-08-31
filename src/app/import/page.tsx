import { redirect } from 'next/navigation';
import { desc } from 'drizzle-orm';
import { db } from '@/db';
import { imports } from '@/db/schema';
import { isAuthenticated } from '@/lib/auth';
import { IMPORT_KINDS, runImport, type ImportKind } from '@/importers';
import { Card, Button, inputClass } from '../_components/ui';

export const dynamic = 'force-dynamic';

async function handleImport(formData: FormData) {
  'use server';
  const kind = String(formData.get('kind')) as ImportKind;
  const file = formData.get('file');

  if (!(file instanceof File) || file.size === 0) {
    redirect(`/import?error=${encodeURIComponent('Choose a CSV file to upload.')}`);
  }

  const text = await (file as File).text();

  try {
    const report = await runImport(kind, (file as File).name, text);
    const summary =
      `Read ${report.rowsRead} row(s), wrote ${report.rowsWritten}, skipped ${report.rowsSkipped}.` +
      (report.duplicateOf ? ' This exact file was already imported once; re-running updated existing records.' : '') +
      (report.warnings.length > 0 ? ' ' + report.warnings.join(' ') : '');
    redirect(`/import?ok=${encodeURIComponent(summary)}`);
  } catch (err) {
    // redirect() throws internally; let that pass through untouched.
    if (err && typeof err === 'object' && 'digest' in err && String((err as { digest?: string }).digest).startsWith('NEXT_REDIRECT')) {
      throw err;
    }
    redirect(`/import?error=${encodeURIComponent(err instanceof Error ? err.message : String(err))}`);
  }
}

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  if (!(await isAuthenticated())) redirect('/login');
  const sp = await searchParams;

  const history = await db.select().from(imports).orderBy(desc(imports.createdAt)).limit(10);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold text-white">Import</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          Upload exports from apps that have no personal-use API. Column names are matched flexibly, so exports from
          different apps and app versions generally just work.
        </p>
      </header>

      {sp.ok && (
        <div className="rounded border border-accent-good/30 bg-accent-good/10 px-4 py-3 text-sm text-accent-good">
          {sp.ok}
        </div>
      )}
      {sp.error && (
        <div className="rounded border border-accent-bad/30 bg-accent-bad/10 px-4 py-3 text-sm text-accent-bad">
          {sp.error}
        </div>
      )}

      <Card title="Upload a CSV">
        <form action={handleImport} className="space-y-4">
          <div>
            <label htmlFor="kind" className="mb-1 block text-xs font-medium text-slate-400">
              What is this file?
            </label>
            <select id="kind" name="kind" className={inputClass} defaultValue="macrofactor">
              {IMPORT_KINDS.map((k) => (
                <option key={k.kind} value={k.kind}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="file" className="mb-1 block text-xs font-medium text-slate-400">
              CSV file
            </label>
            <input id="file" name="file" type="file" accept=".csv,text/csv,text/plain" className={inputClass} required />
          </div>

          <Button type="submit">Import</Button>
        </form>

        <dl className="mt-6 space-y-3 border-t border-ink-line pt-4">
          {IMPORT_KINDS.map((k) => (
            <div key={k.kind}>
              <dt className="text-xs font-medium text-slate-300">{k.label}</dt>
              <dd className="mt-0.5 text-xs text-slate-500">{k.help}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {history.length > 0 && (
        <Card title="Recent imports">
          <table className="w-full text-sm">
            <tbody>
              {history.map((h) => (
                <tr key={h.id} className="border-t border-ink-line first:border-0">
                  <td className="py-2 text-slate-300">{h.kind}</td>
                  <td className="max-w-[16rem] truncate py-2 text-slate-500">{h.fileName}</td>
                  <td className="tnum py-2 text-right text-slate-400">
                    {h.rowsWritten}/{h.rowsRead}
                  </td>
                  <td className="tnum py-2 text-right text-slate-500">{h.createdAt.toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
