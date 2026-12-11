/**
 * Wires the real dependencies into runMonitor(): Supabase, the feed fetch, the
 * Claude call, the clock and the limits.
 */

import { normalizeFeedUrl } from '@/lib/monitoring/feed';
import type { MonitorConfig, MonitorDeps } from '@/lib/monitoring/run';
import { classifierModel, classifyWithClaude, isClassifierConfigured } from './monitoring-ai';
import { createMonitorStore, monitoringDb } from './monitoring-store';

const FEED_TIMEOUT_MS = 10_000;
const MAX_FEED_CHARS = 2_000_000;
const DEFAULT_MIN_REFRESH_MINUTES = 15;
const DEFAULT_AI_DAILY_CAP = 300;

function positiveIntEnv(name: string, fallback: number): number {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function monitorConfig(): MonitorConfig {
  return {
    minIntervalMs: positiveIntEnv('MONITOR_MIN_REFRESH_MINUTES', DEFAULT_MIN_REFRESH_MINUTES) * 60_000,
    perRunClassifyCap: 20,
    dailyClassifyCap: positiveIntEnv('MONITOR_AI_DAILY_CAP', DEFAULT_AI_DAILY_CAP),
    maxAttempts: 3,
    // Last batch starts by 25 s; a call takes at most about 30 s with one retry; under the route's 60 s limit.
    timeBudgetMs: 25_000,
    concurrency: 4,
  };
}

/** Playwright turns this off so a test run never pulls feeds or writes rows. */
export function isAutoRefreshEnabled(): boolean {
  return process.env.MONITOR_AUTO_REFRESH !== 'off';
}

/**
 * The only outbound fetch in this module. The link is re-validated here, not
 * just at save time, and redirects are refused, so the request can only ever
 * go to google.com/alerts/feeds/…
 */
export async function fetchFeed(rssUrl: string): Promise<string> {
  const url = normalizeFeedUrl(rssUrl);
  if (!url) throw new Error('Feed link is not a Google Alerts feed');

  const response = await fetch(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; BrandMonitor/1.0)',
      accept: 'application/atom+xml, application/xml;q=0.9',
    },
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Feed returned HTTP ${response.status}`);

  const body = await response.text();
  if (body.length > MAX_FEED_CHARS) throw new Error('Feed response is too large');
  return body;
}

export function monitorDeps(): MonitorDeps | null {
  const db = monitoringDb();
  if (!db) return null;
  return {
    store: createMonitorStore(db),
    fetchFeed,
    classify: isClassifierConfigured() ? classifyWithClaude : null,
    model: classifierModel(),
    now: () => new Date(),
    onError: (context, error) => console.error(`[monitoring] ${context}`, error),
    config: monitorConfig(),
  };
}
