/**
 * GET /monitoring/export — the filtered mentions list as CSV (R8).
 * Takes the same query string as the Mentions page, so "export what I am
 * looking at" is just the same filters on a different path.
 */

import { exportMentions, monitoringDb } from '@/data/monitoring-store';
import { isoDay } from '@/lib/dates';
import { mentionsToCsv } from '@/lib/monitoring/csv';
import { parseFilters } from '@/lib/monitoring/filters';

export const dynamic = 'force-dynamic';

/** Excel only reads a CSV as UTF-8 when it starts with a byte-order mark. */
const UTF8_BOM = '\uFEFF';

export async function GET(request: Request): Promise<Response> {
  const db = monitoringDb();
  if (!db) return new Response('The database is not connected.', { status: 503 });

  const filters = parseFilters(Object.fromEntries(new URL(request.url).searchParams));
  try {
    const mentions = await exportMentions(db, filters);
    const today = isoDay(new Date().toISOString());
    return new Response(UTF8_BOM + mentionsToCsv(mentions), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="joola-mentions-${today}.csv"`,
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    console.error('[monitoring] export failed', error);
    return new Response('The export failed. Please try again.', { status: 500 });
  }
}
