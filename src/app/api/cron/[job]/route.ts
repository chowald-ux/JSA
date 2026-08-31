import { NextResponse } from 'next/server';
import { checkCronSecret } from '@/lib/auth';
import { syncAll } from '@/providers/sync';
import { evaluateAll, runDailyDigest } from '@/alerts/evaluate';

/**
 * HTTP entry points for scheduled work, for anyone who would rather drive this
 * from system cron than run the worker container.
 *
 *   curl -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/cron/sync
 *   curl -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/cron/digest
 */
export async function POST(req: Request, { params }: { params: Promise<{ job: string }> }) {
  if (!checkCronSecret(req)) {
    return NextResponse.json({ error: 'Unauthorised. Set CRON_SECRET and send it as a bearer token.' }, { status: 401 });
  }

  const { job } = await params;

  try {
    switch (job) {
      case 'sync': {
        const results = await syncAll();
        const fired = await evaluateAll();
        return NextResponse.json({ ok: true, results, alertsFired: fired.length });
      }
      case 'alerts': {
        const fired = await evaluateAll();
        return NextResponse.json({ ok: true, fired });
      }
      case 'digest': {
        const result = await runDailyDigest();
        return NextResponse.json({ ok: true, ...result });
      }
      default:
        return NextResponse.json({ error: `Unknown job: ${job}. Use sync, alerts or digest.` }, { status: 404 });
    }
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export const GET = POST;
