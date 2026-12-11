/**
 * Dashboard filters live in the URL, so a filtered view can be bookmarked and
 * the CSV export can reuse the exact same query. Every value is validated here;
 * nothing from the query string reaches the database unchecked.
 */

import { CATEGORIES, type Category } from './classify';
import { STATUSES, type MentionStatus } from './status';

export const PAGE_SIZE = 50;
const MAX_PAGE = 10_000;

export const RISK_FILTERS = ['high', 'medium', 'low', 'unclassified'] as const;
export type RiskFilter = (typeof RISK_FILTERS)[number];

export interface MentionFilters {
  risk: RiskFilter | null;
  category: Category | null;
  status: MentionStatus | null;
  keywordId: string | null;
  /** Calendar days (YYYY-MM-DD), compared against first_seen_at. */
  from: string | null;
  to: string | null;
  page: number;
}

type Params = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

/**
 * A real calendar day. `2026-02-31` has the right shape but would make the
 * database reject the whole query, so it is checked by round-trip. This is a
 * validity check on a filter value, not an evidence date being re-rendered.
 */
function isDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function oneOf<T extends string>(value: string, allowed: readonly T[]): T | null {
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

export function parseFilters(params: Params): MentionFilters {
  const keyword = first(params.keyword);
  const from = first(params.from);
  const to = first(params.to);
  const page = Number.parseInt(first(params.page), 10);

  return {
    risk: oneOf(first(params.risk), RISK_FILTERS),
    category: oneOf(first(params.category), CATEGORIES),
    status: oneOf(first(params.status), STATUSES),
    keywordId: isUuid(keyword) ? keyword : null,
    from: isDay(from) ? from : null,
    to: isDay(to) ? to : null,
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
  };
}

export function filtersToQuery(filters: MentionFilters, page = 1): string {
  const query = new URLSearchParams();
  if (filters.risk) query.set('risk', filters.risk);
  if (filters.category) query.set('category', filters.category);
  if (filters.status) query.set('status', filters.status);
  if (filters.keywordId) query.set('keyword', filters.keywordId);
  if (filters.from) query.set('from', filters.from);
  if (filters.to) query.set('to', filters.to);
  if (page > 1) query.set('page', String(page));
  return query.toString();
}

export function pageRange(page: number): { from: number; to: number } {
  const from = (page - 1) * PAGE_SIZE;
  return { from, to: from + PAGE_SIZE - 1 };
}
