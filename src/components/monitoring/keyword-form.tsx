'use client';

import { useActionState } from 'react';
import { saveKeywordAction } from '@/app/monitoring/actions';
import type { FormState, Keyword } from '@/lib/monitoring/types';
import { KEYWORD_KINDS, KEYWORD_KIND_LABEL } from '@/lib/monitoring/validate';
import { BUTTON, INPUT, LABEL } from './styles';

const INITIAL: FormState = { ok: false, message: '' };

/** Adds a keyword when `keyword` is absent, edits it otherwise. */
export function KeywordForm({ keyword }: { keyword?: Keyword }) {
  const [state, action, pending] = useActionState(saveKeywordAction, INITIAL);
  // Ids must be unique on a page that renders one form per keyword.
  const uid = keyword?.id ?? 'new';

  return (
    <form action={action} className="space-y-4">
      {keyword && <input type="hidden" name="id" value={keyword.id} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr]">
        <div>
          <label htmlFor={`kw-term-${uid}`} className={LABEL}>
            Keyword
          </label>
          <input
            id={`kw-term-${uid}`}
            name="term"
            type="text"
            required
            minLength={2}
            maxLength={80}
            defaultValue={keyword?.term ?? ''}
            placeholder={'"JOOLA outlet"'}
            className={`${INPUT} mono`}
          />
        </div>
        <div>
          <label htmlFor={`kw-kind-${uid}`} className={LABEL}>
            Type
          </label>
          {/* Keyed on the saved type so the control resets to it after a save. */}
          <select
            key={keyword?.kind ?? 'new'}
            id={`kw-kind-${uid}`}
            name="kind"
            defaultValue={keyword?.kind ?? 'brand'}
            className={INPUT}
          >
            {KEYWORD_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {KEYWORD_KIND_LABEL[kind]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={`kw-rss-${uid}`} className={LABEL}>
          Google Alerts RSS link
        </label>
        <input
          id={`kw-rss-${uid}`}
          name="rssUrl"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          defaultValue={keyword?.rssUrl ?? ''}
          placeholder="https://www.google.com/alerts/feeds/…"
          className={`${INPUT} mono`}
        />
      </div>

      <label htmlFor={`kw-active-${uid}`} className="flex min-h-10 cursor-pointer items-center gap-2 text-[13px]">
        <input
          id={`kw-active-${uid}`}
          type="checkbox"
          name="isActive"
          defaultChecked={keyword?.isActive ?? true}
          className="size-4 accent-[var(--color-info)]"
        />
        Monitor this keyword
      </label>

      <button type="submit" disabled={pending} className={BUTTON}>
        {pending ? 'Saving…' : keyword ? 'Save changes' : 'Add keyword'}
      </button>

      {state.message && (
        <p
          id={`kw-result-${uid}`}
          role={state.ok ? 'status' : 'alert'}
          className={`text-[13px] leading-relaxed ${state.ok ? 'text-[var(--color-safe)]' : 'text-[var(--color-critical)]'}`}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
