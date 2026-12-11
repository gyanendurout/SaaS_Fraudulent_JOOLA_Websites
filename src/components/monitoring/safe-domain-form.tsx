'use client';

import { useActionState } from 'react';
import { addSafeDomainAction } from '@/app/monitoring/actions';
import type { FormState } from '@/lib/monitoring/types';
import { SAFE_KIND_LABEL } from '@/lib/monitoring/validate';
import { BUTTON, INPUT, LABEL } from './styles';

const INITIAL: FormState = { ok: false, message: '' };

export function SafeDomainForm() {
  const [state, action, pending] = useActionState(addSafeDomainAction, INITIAL);

  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr]">
        <div>
          <label htmlFor="safe-domain" className={LABEL}>
            Domain
          </label>
          <input
            id="safe-domain"
            name="domain"
            type="text"
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="pickleballcentral.com"
            className={`${INPUT} mono`}
          />
        </div>
        <div>
          <label htmlFor="safe-kind" className={LABEL}>
            Type
          </label>
          <select id="safe-kind" name="kind" defaultValue="authorized_reseller" className={INPUT}>
            <option value="official">{SAFE_KIND_LABEL.official}</option>
            <option value="authorized_reseller">{SAFE_KIND_LABEL.authorized_reseller}</option>
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="safe-note" className={LABEL}>
          Note (optional)
        </label>
        <input id="safe-note" name="note" type="text" maxLength={200} className={INPUT} />
      </div>

      <button type="submit" disabled={pending} className={BUTTON}>
        {pending ? 'Saving…' : 'Add to safe list'}
      </button>

      {state.message && (
        <p
          id="safe-result"
          role={state.ok ? 'status' : 'alert'}
          className={`text-[13px] leading-relaxed ${state.ok ? 'text-[var(--color-safe)]' : 'text-[var(--color-critical)]'}`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
