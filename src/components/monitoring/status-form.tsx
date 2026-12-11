'use client';

import { useActionState } from 'react';
import { changeStatusAction } from '@/app/monitoring/actions';
import { STATUS_LABEL, allowedTransitions, type MentionStatus } from '@/lib/monitoring/status';
import type { FormState } from '@/lib/monitoring/types';
import { BUTTON, INPUT, LABEL } from './styles';

const INITIAL: FormState = { ok: false, message: '' };

export function StatusForm({
  mentionId,
  status,
  confirmHint,
}: {
  mentionId: string;
  status: MentionStatus;
  /** What choosing "Confirmed infringement" will do to the tracked-domain list. */
  confirmHint: string;
}) {
  const [state, action, pending] = useActionState(changeStatusAction, INITIAL);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={mentionId} />

      <div>
        <label htmlFor="review-status" className={LABEL}>
          Status
        </label>
        {/* Keyed on the saved status so the control resets to it after a save. */}
        <select
          key={status}
          id="review-status"
          name="to"
          defaultValue={status}
          aria-describedby="review-hint"
          className={INPUT}
        >
          <option value={status}>{STATUS_LABEL[status]} (no change)</option>
          {allowedTransitions(status).map((to) => (
            <option key={to} value={to}>
              {STATUS_LABEL[to]}
            </option>
          ))}
        </select>
        <p id="review-hint" className="mt-2 text-[12px] leading-relaxed text-[var(--color-ink-dim)]">
          {confirmHint}
        </p>
      </div>

      <div>
        <label htmlFor="review-note" className={LABEL}>
          Note
        </label>
        <textarea id="review-note" name="note" rows={3} maxLength={2000} className={INPUT} />
      </div>

      <button type="submit" disabled={pending} className={BUTTON}>
        {pending ? 'Saving…' : 'Save'}
      </button>

      {state.message && (
        <p
          id="review-result"
          role={state.ok ? 'status' : 'alert'}
          className={`text-[13px] leading-relaxed ${state.ok ? 'text-[var(--color-safe)]' : 'text-[var(--color-critical)]'}`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
