import Link from 'next/link';
import { Stat } from '@/components/primitives';
import { AutoRefresh } from '@/components/monitoring/auto-refresh';
import { RiskBadge, StatusBadge } from '@/components/monitoring/badges';
import { DatabaseMissing } from '@/components/monitoring/database-missing';
import { BUTTON, BUTTON_QUIET, INPUT, LABEL, LINK, NOTICE, TD, TH } from '@/components/monitoring/styles';
import { isClassifierConfigured } from '@/data/monitoring-ai';
import { isAutoRefreshEnabled, monitorConfig } from '@/data/monitoring-runtime';
import { latestRun, listKeywords, listMentions, monitoringDb, riskCounts } from '@/data/monitoring-store';
import { isoDay } from '@/lib/dates';
import { CATEGORIES, CATEGORY_LABEL } from '@/lib/monitoring/classify';
import { PAGE_SIZE, filtersToQuery, parseFilters } from '@/lib/monitoring/filters';
import { STATUSES, STATUS_LABEL } from '@/lib/monitoring/status';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const RISK_OPTIONS = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
  { value: 'unclassified', label: 'Unclassified' },
];

function FilterSelect({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
}) {
  const id = `filter-${name}`;
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <select id={id} name={name} defaultValue={value} className={INPUT}>
        <option value="">Any</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export default async function MonitoringPage({ searchParams }: { searchParams: SearchParams }) {
  const db = monitoringDb();
  if (!db) return <DatabaseMissing />;

  const filters = parseFilters(await searchParams);
  const [{ mentions, total }, counts, keywords, run] = await Promise.all([
    listMentions(db, filters),
    riskCounts(db),
    listKeywords(db),
    latestRun(db),
  ]);

  const feedsReady = keywords.filter((k) => k.isActive && k.rssUrl).length;
  const feedsFailing = keywords.filter((k) => k.isActive && k.rssUrl && k.lastFetchOk === false).length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const exportQuery = filtersToQuery(filters);
  const hasFilters = exportQuery !== '';

  return (
    <div className="space-y-8">
      <section aria-label="Summary" className="flex flex-wrap items-end justify-between gap-6">
        <div className="grid grid-cols-2 gap-x-10 gap-y-6 sm:grid-cols-4">
          <Stat value={counts.high} label="High risk" tone="critical" />
          <Stat value={counts.medium} label="Medium risk" tone="warn" />
          <Stat value={counts.low} label="Low risk" />
          <Stat value={counts.unclassified} label="Unclassified" />
        </div>
        <AutoRefresh
          lastRunAt={run?.startedAt ?? null}
          staleAfterMs={monitorConfig().minIntervalMs}
          enabled={isAutoRefreshEnabled() && feedsReady > 0}
        />
      </section>

      {feedsReady === 0 && (
        <p className={NOTICE} role="note">
          <strong className="font-semibold text-[var(--color-warn)]">No Google Alerts feeds yet.</strong>{' '}
          Nothing can be pulled until at least one keyword has a feed link.{' '}
          <Link href="/monitoring/keywords" className={`${LINK} inline-flex min-h-10 items-center`}>
            Add feed links on the Keywords page
          </Link>
          .
        </p>
      )}
      {feedsFailing > 0 && (
        <p className={NOTICE} role="note">
          <strong className="font-semibold text-[var(--color-warn)]">
            {feedsFailing} feed{feedsFailing === 1 ? '' : 's'} could not be read on the last check.
          </strong>{' '}
          Mentions for those keywords may be missing.{' '}
          <Link href="/monitoring/keywords" className={`${LINK} inline-flex min-h-10 items-center`}>
            See which ones
          </Link>
          .
        </p>
      )}
      {!isClassifierConfigured() && (
        <p className={NOTICE} role="note">
          <strong className="font-semibold text-[var(--color-warn)]">AI scoring is off.</strong> No{' '}
          <span className="mono">ANTHROPIC_API_KEY</span> is set, so new mentions are saved as
          Unclassified.
        </p>
      )}

      {/* Keyed on the applied filters: a select does not follow a changed defaultValue, so without
          the key the controls would keep the old choices after "Clear" or a tab link. */}
      <form key={exportQuery} method="get" action="/monitoring" aria-label="Filter mentions" className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <FilterSelect name="risk" label="Risk" value={filters.risk ?? ''} options={RISK_OPTIONS} />
          <FilterSelect
            name="category"
            label="Category"
            value={filters.category ?? ''}
            options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
          />
          <FilterSelect
            name="status"
            label="Status"
            value={filters.status ?? ''}
            options={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
          />
          <FilterSelect
            name="keyword"
            label="Keyword"
            value={filters.keywordId ?? ''}
            options={keywords.map((k) => ({ value: k.id, label: k.term }))}
          />
          <div>
            <label htmlFor="filter-from" className={LABEL}>
              Found from
            </label>
            <input id="filter-from" name="from" type="date" defaultValue={filters.from ?? ''} className={INPUT} />
          </div>
          <div>
            <label htmlFor="filter-to" className={LABEL}>
              Found to
            </label>
            <input id="filter-to" name="to" type="date" defaultValue={filters.to ?? ''} className={INPUT} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={BUTTON}>
            Apply filters
          </button>
          {hasFilters && (
            <Link href="/monitoring" className={BUTTON_QUIET}>
              Clear
            </Link>
          )}
          {/* A plain anchor: this is a file download, not a page navigation. */}
          <a href={`/monitoring/export${hasFilters ? `?${exportQuery}` : ''}`} className={`${BUTTON_QUIET} sm:ml-auto`}>
            Export CSV
          </a>
        </div>
      </form>

      <section aria-labelledby="mentions-heading">
        <h2
          id="mentions-heading"
          className="mono mb-4 text-[12px] font-medium uppercase tracking-[0.18em] text-[var(--color-ink-faint)]"
        >
          Mentions <span className="ml-2 tabular-nums">{total}</span>
        </h2>

        {mentions.length === 0 ? (
          <p className="rounded border border-[var(--color-line)] px-4 py-8 text-center text-[14px] text-[var(--color-ink-dim)]">
            {hasFilters ? 'No mentions match these filters.' : 'No mentions have been found yet.'}
          </p>
        ) : (
          <div className="relative overflow-x-auto rounded border border-[var(--color-line)]">
            <table className="w-full border-collapse" style={{ minWidth: '980px' }}>
              <caption className="sr-only">
                Mentions, highest risk first, then newest. Open a title for the AI reasons and the review form.
              </caption>
              <thead>
                <tr className="border-b border-[var(--color-line)] bg-[var(--color-surface)]">
                  <th scope="col" className={TH}>Domain</th>
                  <th scope="col" className={TH}>Title</th>
                  <th scope="col" className={TH}>Risk</th>
                  <th scope="col" className={TH}>Category</th>
                  <th scope="col" className={TH}>Found</th>
                  <th scope="col" className={TH}>Status</th>
                </tr>
              </thead>
              <tbody>
                {mentions.map((m) => (
                  <tr
                    key={m.id}
                    className="border-b border-[var(--color-line)] transition-colors duration-150 last:border-0 hover:bg-[var(--color-surface)]"
                  >
                    <td className={`${TD} mono break-all`}>{m.domain}</td>
                    <td className={TD}>
                      <Link href={`/monitoring/mention/${m.id}`} className={`${LINK} inline-flex min-h-10 items-center`}>
                        {m.title || m.url}
                      </Link>
                    </td>
                    <td className={TD}>
                      <RiskBadge mention={m} />
                    </td>
                    <td className={TD}>{m.category ? CATEGORY_LABEL[m.category] : '—'}</td>
                    <td className={`${TD} mono text-[12px]`}>{isoDay(m.firstSeenAt)}</td>
                    <td className={TD}>
                      <StatusBadge status={m.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center gap-3 text-[13px]">
            {filters.page > 1 && (
              <Link href={`/monitoring?${filtersToQuery(filters, filters.page - 1)}`} className={BUTTON_QUIET}>
                Previous
              </Link>
            )}
            <span className="mono text-[12px] text-[var(--color-ink-dim)]">
              Page {filters.page} of {totalPages}
            </span>
            {filters.page < totalPages && (
              <Link href={`/monitoring?${filtersToQuery(filters, filters.page + 1)}`} className={BUTTON_QUIET}>
                Next
              </Link>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
