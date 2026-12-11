/** Class strings shared by the monitoring forms and tables. Copied from the existing scan form and tables. */

export const INPUT =
  'min-h-11 w-full rounded border border-[var(--color-line-bright)] bg-[var(--color-surface)] px-3 py-2 ' +
  'text-[14px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-faint)] placeholder:opacity-50 transition-colors ' +
  'duration-150 hover:border-[var(--color-ink-faint)]';

export const BUTTON =
  'min-h-11 cursor-pointer rounded bg-[var(--color-ink)] px-5 text-[14px] font-medium ' +
  'text-[var(--color-void)] transition-opacity duration-150 hover:opacity-85 ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

export const BUTTON_QUIET =
  'inline-flex min-h-11 cursor-pointer items-center rounded border border-[var(--color-line-bright)] px-4 ' +
  'text-[13px] text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-raised)] ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

export const LABEL =
  'mono mb-1 block text-[11px] uppercase tracking-[0.14em] text-[var(--color-ink-faint)]';

export const TH =
  'mono px-4 py-3 text-left text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--color-ink-faint)]';

export const TD = 'px-4 py-3 align-top text-[13px] text-[var(--color-ink)]';

export const NOTICE =
  'rounded border border-[var(--color-warn)]/40 bg-[var(--color-warn-dim)] px-4 py-3 text-[13px] ' +
  'leading-relaxed text-[var(--color-ink)]';

export const LINK =
  'cursor-pointer underline decoration-[var(--color-line-bright)] decoration-dotted underline-offset-4 ' +
  'transition-colors duration-150 hover:text-[var(--color-info)] hover:decoration-[var(--color-info)]';
