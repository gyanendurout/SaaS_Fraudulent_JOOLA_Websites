/**
 * POST /api/monitoring/refresh — pull Google Alerts now.
 *
 * Called by the Mentions page on visit and by GitHub Actions every 3 hours.
 * It is public, like the rest of the app. What keeps that safe is inside
 * runMonitor(): the throttle, the AI caps, and feeds restricted to google.com.
 *
 * A route handler rather than a server action on purpose: Next.js runs server
 * actions one at a time per client, so a 30-second pull would block the
 * reviewer's status changes.
 */

import { monitorDeps } from '@/data/monitoring-runtime';
import { runMonitor } from '@/lib/monitoring/run';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  const deps = monitorDeps();
  if (!deps) {
    return Response.json({ ok: false, error: 'The database is not connected.' }, { status: 503 });
  }

  const trigger = request.headers.get('x-monitor-trigger') === 'schedule' ? 'schedule' : 'visit';
  try {
    const result = await runMonitor(trigger, deps);
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error('[monitoring] refresh failed', error);
    return Response.json({ ok: false, error: 'The pull failed. Nothing was changed.' }, { status: 500 });
  }
}
