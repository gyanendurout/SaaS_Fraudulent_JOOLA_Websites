/**
 * Supabase access for brand monitoring. Server-only: uses the secret key.
 *
 * The bp_monitor_* and bp_mention* tables have RLS enabled with no anon policy,
 * so nothing here is reachable with the publishable key.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isoDay } from '@/lib/dates';
import { safeListClassification, type Category, type RiskLevel } from '@/lib/monitoring/classify';
import { pageRange, type MentionFilters } from '@/lib/monitoring/filters';
import { planPromotion } from '@/lib/monitoring/promote';
import { SAFE_LIST_MODEL, type MonitorStore } from '@/lib/monitoring/run';
import type { SafeDomain, SafeKind } from '@/lib/monitoring/safe-list';
import { STATUS_LABEL, canTransition, type MentionStatus } from '@/lib/monitoring/status';
import type {
  AiStatus,
  Keyword,
  Mention,
  MentionEvent,
  MonitorRun,
  RiskCounts,
  SafeDomainRow,
} from '@/lib/monitoring/types';
import type {
  KeywordInput,
  KeywordKind,
  Result,
  SafeDomainInput,
  StatusChangeInput,
} from '@/lib/monitoring/validate';

type Db = SupabaseClient;
type Row = Record<string, unknown>;

const MAX_KEYWORDS = 50;
const EXPORT_LIMIT = 5000;
const EXPORT_PAGE_SIZE = 1000;
const HASH_LOOKUP_CHUNK = 50;
const UNIQUE_VIOLATION = '23505';
const RANGE_NOT_SATISFIABLE = 'PGRST103';

/** Null when the environment is not configured; callers show an empty state. */
export function monitoringDb(): Db | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

interface DbResult {
  data?: unknown;
  error: { message: string; code?: string } | null;
}

function rowsOf(result: DbResult, what: string): Row[] {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return (result.data ?? []) as Row[];
}

function ensure(result: DbResult, what: string): void {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
}

function toMention(r: Row): Mention {
  return {
    id: r.id as string,
    url: r.url as string,
    domain: r.domain as string,
    hostname: r.hostname as string,
    title: (r.title as string) ?? '',
    snippet: (r.snippet as string) ?? '',
    publishedAt: (r.published_at as string | null) ?? null,
    firstSeenAt: r.first_seen_at as string,
    aiStatus: r.ai_status as AiStatus,
    category: (r.category as Category | null) ?? null,
    riskScore: (r.risk_score as number | null) ?? null,
    riskLevel: (r.risk_level as RiskLevel | null) ?? null,
    reasons: Array.isArray(r.reasons) ? r.reasons.filter((x): x is string => typeof x === 'string') : [],
    safeListed: r.safe_listed === true,
    status: r.status as MentionStatus,
    reviewerNote: (r.reviewer_note as string | null) ?? null,
    promotedDomainId: (r.promoted_domain_id as string | null) ?? null,
  };
}

function toKeyword(r: Row): Keyword {
  return {
    id: r.id as string,
    term: r.term as string,
    kind: r.kind as KeywordKind,
    rssUrl: (r.rss_url as string | null) ?? null,
    isActive: r.is_active === true,
    lastFetchedAt: (r.last_fetched_at as string | null) ?? null,
    lastFetchOk: (r.last_fetch_ok as boolean | null) ?? null,
    lastFetchError: (r.last_fetch_error as string | null) ?? null,
  };
}

/* ------------------------------------------------------------------ *
 * Pipeline store (implements MonitorStore from src/lib/monitoring/run)
 * ------------------------------------------------------------------ */

export async function listSafeDomains(db: Db): Promise<SafeDomainRow[]> {
  const found = rowsOf(
    await db.from('bp_monitor_safe_domains').select('id, domain, kind, note').order('domain'),
    'load safe list'
  );
  return found.map((r) => ({
    id: r.id as string,
    domain: r.domain as string,
    kind: r.kind as SafeKind,
    note: (r.note as string | null) ?? null,
  }));
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export function createMonitorStore(db: Db): MonitorStore {
  return {
    async latestRunStartedAt() {
      const found = rowsOf(
        await db.from('bp_monitor_runs').select('started_at').order('started_at', { ascending: false }).limit(1),
        'latest run'
      );
      return (found[0]?.started_at as string | undefined) ?? null;
    },

    async startRun(trigger, slot) {
      const result = await db.from('bp_monitor_runs').insert({ trigger, slot }).select('id');
      // The unique index on slot rejects every insert but the first: another run holds it.
      if (result.error?.code === UNIQUE_VIOLATION) return null;
      const created = rowsOf(result, 'start run');
      const id = created[0]?.id;
      if (typeof id !== 'string') throw new Error('start run: no id returned');
      return id;
    },

    async finishRun(runId, result) {
      ensure(
        await db
          .from('bp_monitor_runs')
          .update({
            status: result.status,
            feeds_total: result.feedsTotal,
            feeds_failed: result.feedsFailed,
            items_seen: result.itemsSeen,
            mentions_new: result.mentionsNew,
            classified: result.classified,
            classify_failed: result.classifyFailed,
            error_message: result.errorMessage,
            finished_at: result.finishedAt,
          })
          .eq('id', runId),
        'finish run'
      );
    },

    async activeFeeds() {
      const found = rowsOf(
        await db.from('bp_monitor_keywords').select('id, rss_url').eq('is_active', true).not('rss_url', 'is', null),
        'active feeds'
      );
      return found.map((r) => ({ id: r.id as string, rssUrl: r.rss_url as string }));
    },

    async recordFetch(keywordId, result) {
      ensure(
        await db
          .from('bp_monitor_keywords')
          .update({ last_fetched_at: result.at, last_fetch_ok: result.ok, last_fetch_error: result.error })
          .eq('id', keywordId),
        'record fetch'
      );
    },

    async saveMentions(mentions) {
      // ignoreDuplicates + the unique index on url_hash is what guarantees a
      // URL is stored once, even if two pulls overlap. The returned rows are
      // only the ones actually inserted.
      const inserted = rowsOf(
        await db
          .from('bp_mentions')
          .upsert(
            mentions.map((m) => ({
              url: m.url,
              url_hash: m.urlHash,
              domain: m.domain,
              hostname: m.hostname,
              title: m.title,
              snippet: m.snippet,
              published_at: m.publishedAt,
            })),
            { onConflict: 'url_hash', ignoreDuplicates: true }
          )
          .select('id'),
        'save mentions'
      );

      // Link keywords for every item, including mentions that already existed:
      // a second keyword finding a known URL is still worth recording.
      const idByHash = new Map<string, string>();
      for (const hashes of chunk(mentions.map((m) => m.urlHash), HASH_LOOKUP_CHUNK)) {
        const found = rowsOf(
          await db.from('bp_mentions').select('id, url_hash').in('url_hash', hashes),
          'load mention ids'
        );
        for (const r of found) idByHash.set(r.url_hash as string, r.id as string);
      }
      const links = mentions.flatMap((m) => {
        const mentionId = idByHash.get(m.urlHash);
        return mentionId ? m.keywordIds.map((keywordId) => ({ mention_id: mentionId, keyword_id: keywordId })) : [];
      });
      if (links.length > 0) {
        ensure(
          await db
            .from('bp_mention_keywords')
            .upsert(links, { onConflict: 'mention_id,keyword_id', ignoreDuplicates: true }),
          'link keywords'
        );
      }
      return inserted.length;
    },

    async safeDomains(): Promise<SafeDomain[]> {
      return (await listSafeDomains(db)).map((s) => ({ domain: s.domain, kind: s.kind }));
    },

    async pendingMentions(limit, maxAttempts) {
      const found = rowsOf(
        await db
          .from('bp_mentions')
          .select('id, url, domain, hostname, title, snippet, ai_attempts')
          .neq('ai_status', 'classified')
          .lt('ai_attempts', maxAttempts)
          .order('first_seen_at', { ascending: false })
          .limit(limit),
        'pending mentions'
      );
      return found.map((r) => ({
        id: r.id as string,
        url: r.url as string,
        domain: r.domain as string,
        hostname: r.hostname as string,
        title: (r.title as string) ?? '',
        snippet: (r.snippet as string) ?? '',
        aiAttempts: (r.ai_attempts as number) ?? 0,
      }));
    },

    async aiClassifiedSince(iso) {
      const result = await db
        .from('bp_mentions')
        .select('id', { count: 'exact', head: true })
        .eq('safe_listed', false)
        .gte('classified_at', iso);
      ensure(result, 'count ai calls');
      return result.count ?? 0;
    },

    async saveClassification(id, result, meta) {
      ensure(
        await db
          .from('bp_mentions')
          .update({
            ai_status: 'classified',
            category: result.category,
            risk_score: result.riskScore,
            risk_level: result.riskLevel,
            reasons: result.reasons,
            ai_model: meta.model,
            classified_at: meta.at,
            safe_listed: meta.safeListed,
          })
          .eq('id', id),
        'save classification'
      );
    },

    async recordClassifyFailure(id, attempts) {
      ensure(
        await db.from('bp_mentions').update({ ai_status: 'failed', ai_attempts: attempts }).eq('id', id),
        'record classify failure'
      );
    },
  };
}

/* ------------------------------------------------------------------ *
 * Dashboard reads
 * ------------------------------------------------------------------ */

function filteredMentions(db: Db, f: MentionFilters, withCount: boolean) {
  // The inner join is only added when filtering by keyword, so the common case
  // stays a single-table query.
  const columns = f.keywordId ? '*, bp_mention_keywords!inner(keyword_id)' : '*';
  let query = db.from('bp_mentions').select(columns, withCount ? { count: 'exact' } : undefined);

  if (f.risk === 'unclassified') query = query.neq('ai_status', 'classified');
  else if (f.risk) query = query.eq('risk_level', f.risk);
  if (f.category) query = query.eq('category', f.category);
  if (f.status) query = query.eq('status', f.status);
  if (f.keywordId) query = query.eq('bp_mention_keywords.keyword_id', f.keywordId);
  if (f.from) query = query.gte('first_seen_at', `${f.from}T00:00:00Z`);
  if (f.to) query = query.lte('first_seen_at', `${f.to}T23:59:59.999Z`);

  // R5: highest risk first, then newest. Unclassified rows have no score and sort last.
  // The id is a tie-breaker only: paging needs an order that never changes between requests.
  return query
    .order('risk_score', { ascending: false, nullsFirst: false })
    .order('first_seen_at', { ascending: false })
    .order('id', { ascending: true });
}

export async function listMentions(db: Db, f: MentionFilters): Promise<{ mentions: Mention[]; total: number }> {
  const { from, to } = pageRange(f.page);
  const result = await filteredMentions(db, f, true).range(from, to);
  // A page number past the end is not an error for the reader.
  if (result.error?.code === RANGE_NOT_SATISFIABLE) return { mentions: [], total: 0 };
  return { mentions: rowsOf(result, 'list mentions').map(toMention), total: result.count ?? 0 };
}

export async function exportMentions(db: Db, f: MentionFilters): Promise<Mention[]> {
  // Hosted Supabase caps one response at its "Max rows" setting (1,000 by
  // default) whatever .limit() asks for, so the export is read in pages.
  const found: Row[] = [];
  while (found.length < EXPORT_LIMIT) {
    const offset = found.length;
    const page = rowsOf(
      await filteredMentions(db, f, false).range(offset, offset + EXPORT_PAGE_SIZE - 1),
      'export mentions'
    );
    found.push(...page);
    if (page.length < EXPORT_PAGE_SIZE) break;
  }
  return found.slice(0, EXPORT_LIMIT).map(toMention);
}

export async function riskCounts(db: Db): Promise<RiskCounts> {
  const head = () => db.from('bp_mentions').select('id', { count: 'exact', head: true });
  const [high, medium, low, unclassified] = await Promise.all([
    head().eq('risk_level', 'high'),
    head().eq('risk_level', 'medium'),
    head().eq('risk_level', 'low'),
    head().neq('ai_status', 'classified'),
  ]);
  for (const result of [high, medium, low, unclassified]) ensure(result, 'risk counts');
  return {
    high: high.count ?? 0,
    medium: medium.count ?? 0,
    low: low.count ?? 0,
    unclassified: unclassified.count ?? 0,
  };
}

export async function latestRun(db: Db): Promise<MonitorRun | null> {
  const found = rowsOf(
    await db
      .from('bp_monitor_runs')
      .select('trigger, status, started_at, finished_at, mentions_new, feeds_failed')
      .order('started_at', { ascending: false })
      .limit(1),
    'latest run'
  );
  const r = found[0];
  if (!r) return null;
  return {
    trigger: r.trigger as MonitorRun['trigger'],
    status: r.status as MonitorRun['status'],
    startedAt: r.started_at as string,
    finishedAt: (r.finished_at as string | null) ?? null,
    mentionsNew: (r.mentions_new as number) ?? 0,
    feedsFailed: (r.feeds_failed as number) ?? 0,
  };
}

export async function getMention(
  db: Db,
  id: string
): Promise<{ mention: Mention; keywords: string[]; events: MentionEvent[] } | null> {
  const found = rowsOf(await db.from('bp_mentions').select('*').eq('id', id).limit(1), 'load mention');
  if (!found[0]) return null;

  const [links, events] = await Promise.all([
    db.from('bp_mention_keywords').select('bp_monitor_keywords(term)').eq('mention_id', id),
    db
      .from('bp_mention_events')
      .select('from_status, to_status, note, created_at')
      .eq('mention_id', id)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  const keywords = rowsOf(links, 'load mention keywords')
    .map((r) => (r.bp_monitor_keywords as { term?: unknown } | null)?.term)
    .filter((t): t is string => typeof t === 'string');

  return {
    mention: toMention(found[0]),
    keywords,
    events: rowsOf(events, 'load mention events').map((r) => ({
      fromStatus: (r.from_status as MentionStatus | null) ?? null,
      toStatus: r.to_status as MentionStatus,
      note: (r.note as string | null) ?? null,
      createdAt: r.created_at as string,
    })),
  };
}

export async function listKeywords(db: Db): Promise<Keyword[]> {
  return rowsOf(await db.from('bp_monitor_keywords').select('*').order('created_at'), 'list keywords').map(toKeyword);
}

/* ------------------------------------------------------------------ *
 * Writes (called only from src/app/monitoring/actions.ts)
 * ------------------------------------------------------------------ */

export async function saveKeyword(db: Db, input: KeywordInput): Promise<Result<null>> {
  const values = { term: input.term, kind: input.kind, rss_url: input.rssUrl, is_active: input.isActive };

  if (input.id === null) {
    // Each keyword is a feed fetched on every pull, and each new mention can
    // cost an AI call. With no login, the cap bounds what a stranger can add.
    const existing = await db.from('bp_monitor_keywords').select('id', { count: 'exact', head: true });
    ensure(existing, 'count keywords');
    if ((existing.count ?? 0) >= MAX_KEYWORDS) {
      return { ok: false, error: `No more than ${MAX_KEYWORDS} keywords can be monitored.` };
    }
  }

  const result =
    input.id === null
      ? await db.from('bp_monitor_keywords').insert(values)
      : await db.from('bp_monitor_keywords').update(values).eq('id', input.id).select('id');

  if (result.error?.code === UNIQUE_VIOLATION) return { ok: false, error: 'That keyword is already on the list.' };
  const updated = rowsOf(result, 'save keyword');
  // An update that matches no row is not an error to the database, so check it here.
  if (input.id !== null && updated.length === 0) return { ok: false, error: 'That keyword no longer exists.' };
  return { ok: true, value: null };
}

/**
 * Updates the stored mentions on a domain and its subdomains: the same rule
 * matchSafeDomain applies to new ones. A safe-list domain holds only a-z, 0-9,
 * "." and "-" (checked in code and by the table), so LIKE has nothing to escape.
 */
async function updateMentionsOn(db: Db, domain: string, safeListed: boolean, patch: Row, what: string): Promise<void> {
  ensure(await db.from('bp_mentions').update(patch).eq('safe_listed', safeListed).eq('hostname', domain), what);
  ensure(
    await db.from('bp_mentions').update(patch).eq('safe_listed', safeListed).like('hostname', `%.${domain}`),
    what
  );
}

/**
 * The safe list also applies to mentions scored before the domain was added.
 * Otherwise a site the AI marked High would stay High after it was listed.
 */
export async function addSafeDomain(db: Db, input: SafeDomainInput): Promise<Result<null>> {
  const result = await db.from('bp_monitor_safe_domains').insert(input);
  if (result.error?.code === UNIQUE_VIOLATION) return { ok: false, error: 'That domain is already on the safe list.' };
  ensure(result, 'add safe domain');

  const safe = safeListClassification(input.kind);
  await updateMentionsOn(
    db,
    input.domain,
    false,
    {
      ai_status: 'classified',
      category: safe.category,
      risk_score: safe.riskScore,
      risk_level: safe.riskLevel,
      reasons: safe.reasons,
      ai_model: SAFE_LIST_MODEL,
      classified_at: new Date().toISOString(),
      safe_listed: true,
    },
    'apply safe list to stored mentions'
  );
  return { ok: true, value: null };
}

/**
 * Mentions that were scored low only because of this entry go back to
 * unclassified. The next pull scores them again: by the AI, or by another
 * safe-list entry that still covers them.
 */
export async function removeSafeDomain(db: Db, id: string): Promise<void> {
  const removed = rowsOf(
    await db.from('bp_monitor_safe_domains').delete().eq('id', id).select('domain'),
    'remove safe domain'
  );
  const domain = removed[0]?.domain;
  if (typeof domain !== 'string') return;

  await updateMentionsOn(
    db,
    domain,
    true,
    {
      ai_status: 'pending',
      ai_attempts: 0,
      category: null,
      risk_score: null,
      risk_level: null,
      reasons: [],
      ai_model: null,
      classified_at: null,
      safe_listed: false,
    },
    'release mentions from the safe list'
  );
}

export type PromotionOutcome = 'added' | 'already_listed' | 'skipped_platform' | 'skipped_safe_listed' | null;

async function promoteDomain(
  db: Db,
  mention: { url: string; domain: string; hostname: string },
  nowIso: string
): Promise<{ outcome: PromotionOutcome; domainId: string | null }> {
  const safeList = (await listSafeDomains(db)).map((s) => ({ domain: s.domain, kind: s.kind }));
  const plan = planPromotion(mention, safeList, isoDay(nowIso));
  if (plan.action === 'skip') {
    return { outcome: plan.reason === 'platform' ? 'skipped_platform' : 'skipped_safe_listed', domainId: null };
  }

  // ignoreDuplicates: a domain the sweep already tracks is left exactly as it
  // is. This module never overwrites an existing bp_domains row.
  const inserted = rowsOf(
    await db.from('bp_domains').upsert(plan.row, { onConflict: 'domain', ignoreDuplicates: true }).select('id'),
    'add tracked domain'
  );
  const row =
    inserted[0] ??
    rowsOf(await db.from('bp_domains').select('id').eq('domain', plan.row.domain).limit(1), 'find tracked domain')[0];

  return {
    outcome: inserted.length > 0 ? 'added' : 'already_listed',
    domainId: (row?.id as string | undefined) ?? null,
  };
}

export async function changeMentionStatus(
  db: Db,
  input: StatusChangeInput
): Promise<Result<{ promotion: PromotionOutcome }>> {
  const found = rowsOf(
    await db
      .from('bp_mentions')
      .select('id, url, domain, hostname, status, promoted_domain_id')
      .eq('id', input.id)
      .limit(1),
    'load mention'
  );
  const current = found[0];
  if (!current) return { ok: false, error: 'That mention no longer exists.' };

  const from = current.status as MentionStatus;
  const isNoteOnly = from === input.to;
  if (isNoteOnly && !input.note) return { ok: false, error: 'Choose a new status or write a note.' };
  if (!isNoteOnly && !canTransition(from, input.to)) {
    return {
      ok: false,
      error: `A mention that is "${STATUS_LABEL[from]}" cannot be moved to "${STATUS_LABEL[input.to]}".`,
    };
  }

  const nowIso = new Date().toISOString();
  const promoted =
    !isNoteOnly && input.to === 'confirmed_infringement'
      ? await promoteDomain(
          db,
          { url: current.url as string, domain: current.domain as string, hostname: current.hostname as string },
          nowIso
        )
      : { outcome: null, domainId: null };

  ensure(
    await db
      .from('bp_mentions')
      .update({
        status: input.to,
        promoted_domain_id: promoted.domainId ?? (current.promoted_domain_id as string | null) ?? null,
        ...(isNoteOnly ? {} : { status_changed_at: nowIso }),
        ...(input.note ? { reviewer_note: input.note } : {}),
      })
      .eq('id', input.id),
    'update mention'
  );
  ensure(
    await db
      .from('bp_mention_events')
      .insert({ mention_id: input.id, from_status: from, to_status: input.to, note: input.note }),
    'log mention event'
  );

  return { ok: true, value: { promotion: promoted.outcome } };
}
