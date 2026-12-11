/**
 * One pull: fetch feeds, save new mentions, classify what is pending.
 *
 * Everything that touches the outside world is injected, so this file is pure
 * orchestration and is tested with a fake store.
 *
 * Failure policy: one bad feed or one failed AI call never aborts the pull. It
 * is recorded where a person will see it, and the run is marked `partial`.
 */

import {
  safeListClassification,
  withBrandDomainFloor,
  type Classification,
  type ClassifierInput,
} from './classify';
import { parseAlertsFeed, type FeedItem } from './feed';
import { isPlatformHost, matchSafeDomain, type SafeDomain } from './safe-list';
import { stripControl, truncate } from './text';
import { normalizeUrl, siteOf, urlHash } from './url';

export type Trigger = 'visit' | 'schedule';
export type RunStatus = 'done' | 'partial' | 'failed';

export interface NewMention {
  url: string;
  urlHash: string;
  domain: string;
  hostname: string;
  title: string;
  snippet: string;
  publishedAt: string | null;
  keywordIds: string[];
}

export interface PendingMention {
  id: string;
  url: string;
  domain: string;
  hostname: string;
  title: string;
  snippet: string;
  aiAttempts: number;
}

export interface RunSummary {
  feedsTotal: number;
  feedsFailed: number;
  itemsSeen: number;
  mentionsNew: number;
  classified: number;
  classifyFailed: number;
}

export interface MonitorStore {
  latestRunStartedAt(): Promise<string | null>;
  /** Claims the slot and returns the new run id, or null when another run already holds the slot. */
  startRun(trigger: Trigger, slot: number): Promise<string | null>;
  finishRun(
    runId: string,
    result: RunSummary & { status: RunStatus; errorMessage: string | null; finishedAt: string }
  ): Promise<void>;
  activeFeeds(): Promise<Array<{ id: string; rssUrl: string }>>;
  recordFetch(keywordId: string, result: { ok: boolean; error: string | null; at: string }): Promise<void>;
  /** Inserts mentions that are not stored yet. Returns how many were new. */
  saveMentions(mentions: NewMention[]): Promise<number>;
  safeDomains(): Promise<SafeDomain[]>;
  pendingMentions(limit: number, maxAttempts: number): Promise<PendingMention[]>;
  /** AI calls made since the given time. Safe-list results do not count. */
  aiClassifiedSince(iso: string): Promise<number>;
  saveClassification(
    id: string,
    result: Classification,
    meta: { model: string; safeListed: boolean; at: string }
  ): Promise<void>;
  recordClassifyFailure(id: string, attempts: number): Promise<void>;
}

export interface MonitorConfig {
  minIntervalMs: number;
  perRunClassifyCap: number;
  dailyClassifyCap: number;
  maxAttempts: number;
  timeBudgetMs: number;
  concurrency: number;
}

export interface MonitorDeps {
  store: MonitorStore;
  fetchFeed(rssUrl: string): Promise<string>;
  /** Null when no API key is configured: mentions are saved and stay pending. */
  classify: ((input: ClassifierInput) => Promise<Classification>) | null;
  model: string;
  now(): Date;
  onError(context: string, error: unknown): void;
  config: MonitorConfig;
}

export type RunResult =
  | { skipped: true; reason: 'too_soon' }
  | { skipped: false; status: RunStatus; summary: RunSummary };

const MAX_TITLE_LENGTH = 300;
const MAX_SNIPPET_LENGTH = 1000;
const MAX_ERROR_LENGTH = 300;
const DAY_MS = 86_400_000;
/** Stored as the "model" of a result that came from the safe list, not from the AI. */
export const SAFE_LIST_MODEL = 'safe-list';

function messageOf(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_LENGTH);
}

/** Normalise, drop unusable links, and merge the same URL seen by several feeds. */
export function toNewMentions(feeds: Array<{ keywordId: string; items: FeedItem[] }>): NewMention[] {
  const byHash = new Map<string, NewMention>();
  for (const feed of feeds) {
    for (const item of feed.items) {
      const url = normalizeUrl(item.url);
      const site = url ? siteOf(url) : null;
      if (!url || !site) continue;

      const hash = urlHash(url);
      const seen = byHash.get(hash);
      if (seen) {
        if (!seen.keywordIds.includes(feed.keywordId)) {
          byHash.set(hash, { ...seen, keywordIds: [...seen.keywordIds, feed.keywordId] });
        }
        continue;
      }
      byHash.set(hash, {
        url,
        urlHash: hash,
        domain: site.domain,
        hostname: site.hostname,
        // Feed text is written by the sites being monitored. One character the
        // database rejects would fail the insert for every mention in the pull.
        title: truncate(stripControl(item.title), MAX_TITLE_LENGTH),
        snippet: truncate(stripControl(item.snippet), MAX_SNIPPET_LENGTH),
        publishedAt: item.publishedAt,
        keywordIds: [feed.keywordId],
      });
    }
  }
  return [...byHash.values()];
}

type IngestCounts = Pick<RunSummary, 'feedsTotal' | 'feedsFailed' | 'itemsSeen' | 'mentionsNew'>;
type ClassifyCounts = Pick<RunSummary, 'classified' | 'classifyFailed'>;

async function ingestFeeds(deps: MonitorDeps): Promise<IngestCounts> {
  const feeds = await deps.store.activeFeeds();

  const fetched = await Promise.all(
    feeds.map(async (feed) => {
      const at = deps.now().toISOString();
      try {
        const items = parseAlertsFeed(await deps.fetchFeed(feed.rssUrl));
        await deps.store.recordFetch(feed.id, { ok: true, error: null, at });
        return { keywordId: feed.id, items, failed: false };
      } catch (error) {
        deps.onError(`feed ${feed.id}`, error);
        try {
          await deps.store.recordFetch(feed.id, { ok: false, error: messageOf(error), at });
        } catch (recordError) {
          // The feed is still counted as failed below; the other feeds carry on.
          deps.onError(`record feed failure ${feed.id}`, recordError);
        }
        return { keywordId: feed.id, items: [] as FeedItem[], failed: true };
      }
    })
  );

  const mentions = toNewMentions(fetched);
  const mentionsNew = mentions.length > 0 ? await deps.store.saveMentions(mentions) : 0;

  return {
    feedsTotal: feeds.length,
    feedsFailed: fetched.filter((f) => f.failed).length,
    itemsSeen: fetched.reduce((sum, f) => sum + f.items.length, 0),
    mentionsNew,
  };
}

type Outcome = 'classified' | 'failed' | 'skipped';

async function classifyOne(
  deps: MonitorDeps,
  mention: PendingMention,
  safe: SafeDomain | null,
  useAi: boolean
): Promise<Outcome> {
  const at = deps.now().toISOString();

  if (safe) {
    await deps.store.saveClassification(mention.id, safeListClassification(safe.kind), {
      model: SAFE_LIST_MODEL,
      safeListed: true,
      at,
    });
    return 'classified';
  }
  if (!useAi || !deps.classify) return 'skipped';

  try {
    const result = await deps.classify({
      url: mention.url,
      domain: mention.domain,
      hostname: mention.hostname,
      title: mention.title,
      snippet: mention.snippet,
      isPlatform: isPlatformHost(mention.hostname),
    });
    const floored = withBrandDomainFloor(result, mention.hostname);
    await deps.store.saveClassification(mention.id, floored, { model: deps.model, safeListed: false, at });
    return 'classified';
  } catch (error) {
    deps.onError(`classify ${mention.id}`, error);
    await deps.store.recordClassifyFailure(mention.id, mention.aiAttempts + 1);
    return 'failed';
  }
}

async function classifyPending(deps: MonitorDeps, startedAt: Date): Promise<ClassifyCounts> {
  const { store, config } = deps;
  const dayAgo = new Date(deps.now().getTime() - DAY_MS).toISOString();

  const [pending, safeList, usedToday] = await Promise.all([
    store.pendingMentions(config.perRunClassifyCap, config.maxAttempts),
    store.safeDomains(),
    store.aiClassifiedSince(dayAgo),
  ]);

  // Decide up front who gets an AI call, so the daily cap cannot be overshot by
  // calls that are in flight at the same time.
  let aiBudget = Math.max(0, config.dailyClassifyCap - usedToday);
  const jobs = pending.map((mention) => {
    const safe = matchSafeDomain(mention.hostname, safeList);
    const useAi = !safe && deps.classify !== null && aiBudget > 0;
    if (useAi) aiBudget -= 1;
    return { mention, safe, useAi };
  });

  const outcomes: Outcome[] = [];
  for (let i = 0; i < jobs.length; i += config.concurrency) {
    if (deps.now().getTime() - startedAt.getTime() > config.timeBudgetMs) break;
    const batch = jobs.slice(i, i + config.concurrency);
    outcomes.push(...(await Promise.all(batch.map((j) => classifyOne(deps, j.mention, j.safe, j.useAi)))));
  }

  return {
    classified: outcomes.filter((o) => o === 'classified').length,
    classifyFailed: outcomes.filter((o) => o === 'failed').length,
  };
}

const NO_INGEST: IngestCounts = { feedsTotal: 0, feedsFailed: 0, itemsSeen: 0, mentionsNew: 0 };
const NO_CLASSIFY: ClassifyCounts = { classified: 0, classifyFailed: 0 };

export async function runMonitor(trigger: Trigger, deps: MonitorDeps): Promise<RunResult> {
  const startedAt = deps.now();

  // Throttle. The endpoint is public, so this is also what stops it being used
  // to hammer Google or run up AI cost. Two layers: the read below is the
  // normal path, but parallel requests can all pass it before any row exists.
  // The unique slot claimed by startRun() is what makes them safe: only one
  // insert per slot can succeed.
  const last = await deps.store.latestRunStartedAt();
  if (last && startedAt.getTime() - Date.parse(last) < deps.config.minIntervalMs) {
    return { skipped: true, reason: 'too_soon' };
  }

  const slot = Math.floor(startedAt.getTime() / deps.config.minIntervalMs);
  const runId = await deps.store.startRun(trigger, slot);
  if (runId === null) return { skipped: true, reason: 'too_soon' };

  let ingest = NO_INGEST;
  let classify = NO_CLASSIFY;
  let errorMessage: string | null = null;
  try {
    ingest = await ingestFeeds(deps);
    classify = await classifyPending(deps, startedAt);
  } catch (error) {
    deps.onError('run', error);
    errorMessage = messageOf(error);
  }

  const summary: RunSummary = { ...ingest, ...classify };
  const status: RunStatus = errorMessage
    ? 'failed'
    : summary.feedsFailed > 0 || summary.classifyFailed > 0
      ? 'partial'
      : 'done';

  await deps.store.finishRun(runId, { ...summary, status, errorMessage, finishedAt: deps.now().toISOString() });
  return { skipped: false, status, summary };
}
