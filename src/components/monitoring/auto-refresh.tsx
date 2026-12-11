'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { isoDay } from '@/lib/dates';
import { BUTTON_QUIET } from './styles';

type Phase =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'done'; message: string }
  | { kind: 'error' };

interface RefreshResponse {
  ok?: boolean;
  skipped?: boolean;
  status?: 'done' | 'partial' | 'failed';
  summary?: { mentionsNew?: number };
}

function describeResult(body: RefreshResponse): string {
  if (body.skipped) return 'Checked a few minutes ago. The list is up to date.';

  const found = body.summary?.mentionsNew ?? 0;
  const count = found === 0 ? 'No new mentions' : `${found} new mention${found === 1 ? '' : 's'}`;
  // A pull that ran but could not read every feed, or score every mention, must
  // not read as a clean "nothing new".
  if (body.status === 'failed') return 'The check did not finish. The list below may be out of date.';
  if (body.status === 'partial') return `Checked just now, with problems. ${count} so far.`;
  return `Checked just now. ${count}.`;
}

/**
 * Pulls Google Alerts when the page is opened and the last pull is stale. The
 * page renders from the database first, so the reviewer is never kept waiting
 * on Google or on the AI. The server applies its own throttle regardless of
 * what this component decides.
 */
export function AutoRefresh({
  lastRunAt,
  staleAfterMs,
  enabled,
}: {
  lastRunAt: string | null;
  staleAfterMs: number;
  enabled: boolean;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const startedOnVisit = useRef(false);

  const check = useCallback(async () => {
    setPhase({ kind: 'checking' });
    try {
      const response = await fetch('/api/monitoring/refresh', { method: 'POST' });
      const body = (await response.json()) as RefreshResponse;
      if (!response.ok || !body.ok) {
        setPhase({ kind: 'error' });
        return;
      }
      setPhase({ kind: 'done', message: describeResult(body) });
      if (!body.skipped) router.refresh();
    } catch {
      setPhase({ kind: 'error' });
    }
  }, [router]);

  useEffect(() => {
    if (!enabled || startedOnVisit.current) return;
    // A run timestamp, not an evidence date: Date math is fine here.
    const ageMs = lastRunAt ? Date.now() - Date.parse(lastRunAt) : Number.POSITIVE_INFINITY;
    if (ageMs < staleAfterMs) return;
    startedOnVisit.current = true;
    void check();
  }, [enabled, lastRunAt, staleAfterMs, check]);

  const text =
    phase.kind === 'checking'
      ? 'Checking Google Alerts…'
      : phase.kind === 'done'
        ? phase.message
        : phase.kind === 'error'
          ? 'Could not check Google Alerts. The list below may be out of date.'
          : lastRunAt
            ? `Last checked ${isoDay(lastRunAt)} ${lastRunAt.slice(11, 16)} UTC`
            : 'Not checked yet.';

  return (
    <div className="flex flex-wrap items-center gap-3">
      <p
        id="refresh-status"
        role="status"
        aria-live="polite"
        className={`mono text-[12px] ${phase.kind === 'error' ? 'text-[var(--color-warn)]' : 'text-[var(--color-ink-dim)]'}`}
      >
        {text}
      </p>
      <button type="button" onClick={() => void check()} disabled={phase.kind === 'checking'} className={BUTTON_QUIET}>
        Check now
      </button>
    </div>
  );
}
