import { describe, expect, test, vi } from 'vitest';
import type { Classification } from './classify';
import {
  runMonitor,
  toNewMentions,
  type MonitorConfig,
  type MonitorDeps,
  type MonitorStore,
  type NewMention,
  type PendingMention,
} from './run';

const CONFIG: MonitorConfig = {
  minIntervalMs: 15 * 60_000,
  perRunClassifyCap: 20,
  dailyClassifyCap: 300,
  maxAttempts: 3,
  timeBudgetMs: 45_000,
  concurrency: 4,
};
const NOW = new Date('2026-12-11T10:00:00Z');

function feedXml(urls: string[]): string {
  const entries = urls
    .map((u) => `<entry><title>JOOLA item</title><link href="${u}"/><content>snippet</content></entry>`)
    .join('');
  return `<feed xmlns="http://www.w3.org/2005/Atom"><title>Google Alert</title>${entries}</feed>`;
}

function pending(id: string, hostname: string, aiAttempts = 0): PendingMention {
  return { id, url: `https://${hostname}/p`, domain: hostname, hostname, title: 'JOOLA item', snippet: 's', aiAttempts };
}

function fakeStore(overrides: Partial<MonitorStore> = {}) {
  const state = {
    started: 0,
    finished: [] as Array<Record<string, unknown>>,
    fetches: [] as Array<{ keywordId: string; ok: boolean; error: string | null }>,
    saved: [] as NewMention[],
    classified: new Map<string, { result: Classification; model: string; safeListed: boolean }>(),
    failures: [] as Array<{ id: string; attempts: number }>,
  };
  const store: MonitorStore = {
    latestRunStartedAt: async () => null,
    startRun: async (_trigger, _slot) => {
      state.started += 1;
      return 'run-1';
    },
    finishRun: async (_id, result) => {
      state.finished.push({ ...result });
    },
    activeFeeds: async () => [{ id: 'k1', rssUrl: 'feed-1' }],
    recordFetch: async (keywordId, result) => {
      state.fetches.push({ keywordId, ok: result.ok, error: result.error });
    },
    saveMentions: async (mentions) => {
      state.saved.push(...mentions);
      return mentions.length;
    },
    safeDomains: async () => [{ domain: 'joola.com', kind: 'official' }],
    pendingMentions: async () => [],
    aiClassifiedSince: async () => 0,
    saveClassification: async (id, result, meta) => {
      state.classified.set(id, { result, model: meta.model, safeListed: meta.safeListed });
    },
    recordClassifyFailure: async (id, attempts) => {
      state.failures.push({ id, attempts });
    },
    ...overrides,
  };
  return { store, state };
}

function depsFor(store: MonitorStore, extra: Partial<MonitorDeps> = {}): MonitorDeps {
  return {
    store,
    fetchFeed: async () => feedXml([]),
    classify: null,
    model: 'test-model',
    now: () => NOW,
    onError: () => {},
    config: CONFIG,
    ...extra,
  };
}

const HIGH: Classification = { category: 'counterfeit_seller', riskScore: 85, riskLevel: 'high', reasons: ['r'] };

describe('toNewMentions', () => {
  test('stores a URL found by two feeds once, linked to both keywords', () => {
    const mentions = toNewMentions([
      { keywordId: 'k1', items: [{ title: 't', url: 'https://shop.example/p?utm_source=a', snippet: 's', publishedAt: null }] },
      { keywordId: 'k2', items: [{ title: 't', url: 'https://shop.example/p#top', snippet: 's', publishedAt: null }] },
    ]);
    expect(mentions).toHaveLength(1);
    expect(mentions[0]).toMatchObject({
      url: 'https://shop.example/p',
      domain: 'shop.example',
      hostname: 'shop.example',
      keywordIds: ['k1', 'k2'],
    });
    expect(mentions[0]?.urlHash).toMatch(/^[0-9a-f]{64}$/);
  });

  test('removes characters the database rejects, so one bad item cannot fail the whole pull', () => {
    const mentions = toNewMentions([
      {
        keywordId: 'k1',
        items: [
          {
            title: `${'a'.repeat(299)}\u{1F3D3}`,
            url: 'https://shop.example/p',
            snippet: 'bad\u0000text',
            publishedAt: null,
          },
        ],
      },
    ]);
    expect(mentions[0]?.title).toBe('a'.repeat(299));
    expect(mentions[0]?.snippet).toBe('badtext');
  });

  test('drops an item whose URL cannot be used and truncates long text', () => {
    const mentions = toNewMentions([
      {
        keywordId: 'k1',
        items: [
          { title: 't', url: 'ftp://x.example/a', snippet: 's', publishedAt: null },
          { title: 'T'.repeat(900), url: 'https://ok.example/a', snippet: 'S'.repeat(5000), publishedAt: '2026-12-10T00:00:00Z' },
        ],
      },
    ]);
    expect(mentions).toHaveLength(1);
    expect(mentions[0]?.title).toHaveLength(300);
    expect(mentions[0]?.snippet).toHaveLength(1000);
    expect(mentions[0]?.publishedAt).toBe('2026-12-10T00:00:00Z');
  });
});

describe('runMonitor', () => {
  test('skips when the last pull was less than the minimum interval ago', async () => {
    const { store, state } = fakeStore({ latestRunStartedAt: async () => '2026-12-11T09:50:00Z' });
    expect(await runMonitor('visit', depsFor(store))).toEqual({ skipped: true, reason: 'too_soon' });
    expect(state.started).toBe(0);
  });

  test('runs when the last pull is older than the minimum interval', async () => {
    const { store, state } = fakeStore({ latestRunStartedAt: async () => '2026-12-11T09:40:00Z' });
    const result = await runMonitor('schedule', depsFor(store));
    expect(result.skipped).toBe(false);
    expect(state.started).toBe(1);
  });

  test('skips without fetching when another run already holds the slot', async () => {
    const fetchFeed = vi.fn(async () => feedXml(['https://a.example/1']));
    const { store, state } = fakeStore({ startRun: async () => null });
    expect(await runMonitor('visit', depsFor(store, { fetchFeed }))).toEqual({ skipped: true, reason: 'too_soon' });
    expect(fetchFeed).not.toHaveBeenCalled();
    expect(state.finished).toEqual([]);
  });

  test('claims the slot for the current interval when starting a run', async () => {
    const startRun = vi.fn(async () => 'run-1');
    const { store } = fakeStore({ startRun });
    await runMonitor('schedule', depsFor(store));
    expect(startRun).toHaveBeenCalledWith('schedule', Math.floor(NOW.getTime() / CONFIG.minIntervalMs));
  });

  test('saves new mentions and reports the counts', async () => {
    const { store, state } = fakeStore();
    const result = await runMonitor(
      'visit',
      depsFor(store, { fetchFeed: async () => feedXml(['https://a.example/1', 'https://a.example/2']) })
    );
    expect(result).toEqual({
      skipped: false,
      status: 'done',
      summary: { feedsTotal: 1, feedsFailed: 0, itemsSeen: 2, mentionsNew: 2, classified: 0, classifyFailed: 0 },
    });
    expect(state.saved.map((m) => m.url)).toEqual(['https://a.example/1', 'https://a.example/2']);
    expect(state.fetches).toEqual([{ keywordId: 'k1', ok: true, error: null }]);
    expect(state.finished[0]).toMatchObject({ status: 'done', errorMessage: null, finishedAt: NOW.toISOString() });
  });

  test('records a failed feed, keeps going, and marks the run partial', async () => {
    const { store, state } = fakeStore({
      activeFeeds: async () => [
        { id: 'k1', rssUrl: 'bad' },
        { id: 'k2', rssUrl: 'good' },
      ],
    });
    const result = await runMonitor(
      'visit',
      depsFor(store, {
        fetchFeed: async (url) => {
          if (url === 'bad') throw new Error('Feed returned HTTP 503');
          return feedXml(['https://a.example/1']);
        },
      })
    );
    expect(result).toMatchObject({ skipped: false, status: 'partial', summary: { feedsFailed: 1, mentionsNew: 1 } });
    expect(state.fetches).toContainEqual({ keywordId: 'k1', ok: false, error: 'Feed returned HTTP 503' });
    expect(state.fetches).toContainEqual({ keywordId: 'k2', ok: true, error: null });
  });

  test('treats a response that is not a feed as a failed fetch', async () => {
    const { store, state } = fakeStore();
    await runMonitor('visit', depsFor(store, { fetchFeed: async () => '<html>Sign in</html>' }));
    expect(state.fetches[0]).toMatchObject({ ok: false });
  });

  test('classifies a safe-listed mention as low risk without calling the AI', async () => {
    const classify = vi.fn(async () => HIGH);
    const { store, state } = fakeStore({ pendingMentions: async () => [pending('m1', 'shop.joola.com')] });
    const result = await runMonitor('visit', depsFor(store, { classify }));
    expect(classify).not.toHaveBeenCalled();
    expect(state.classified.get('m1')).toMatchObject({
      result: { category: 'official', riskScore: 0, riskLevel: 'low' },
      model: 'safe-list',
      safeListed: true,
    });
    expect(result).toMatchObject({ summary: { classified: 1 } });
  });

  test('classifies other mentions with the AI and stores the model used', async () => {
    const classify = vi.fn(async () => HIGH);
    const { store, state } = fakeStore({ pendingMentions: async () => [pending('m1', 'joola-outlet.shop')] });
    await runMonitor('visit', depsFor(store, { classify }));
    expect(classify).toHaveBeenCalledWith(
      expect.objectContaining({ hostname: 'joola-outlet.shop', isPlatform: false })
    );
    expect(state.classified.get('m1')).toMatchObject({ result: HIGH, model: 'test-model', safeListed: false });
  });

  test('tells the classifier when the host is a platform', async () => {
    const classify = vi.fn(async () => HIGH);
    const { store } = fakeStore({ pendingMentions: async () => [pending('m1', 'www.amazon.com')] });
    await runMonitor('visit', depsFor(store, { classify }));
    expect(classify).toHaveBeenCalledWith(expect.objectContaining({ isPlatform: true }));
  });

  test('leaves a mention unclassified when the AI call fails, and counts the attempt', async () => {
    const onError = vi.fn();
    const { store, state } = fakeStore({ pendingMentions: async () => [pending('m1', 'x.example', 1)] });
    const result = await runMonitor(
      'visit',
      depsFor(store, {
        onError,
        classify: async () => {
          throw new Error('rate limited');
        },
      })
    );
    expect(state.failures).toEqual([{ id: 'm1', attempts: 2 }]);
    expect(state.classified.size).toBe(0);
    expect(onError).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ status: 'partial', summary: { classifyFailed: 1 } });
  });

  test('leaves mentions pending when no classifier is configured', async () => {
    const { store, state } = fakeStore({ pendingMentions: async () => [pending('m1', 'x.example')] });
    const result = await runMonitor('visit', depsFor(store));
    expect(state.classified.size).toBe(0);
    expect(state.failures).toEqual([]);
    expect(result).toMatchObject({ status: 'done' });
  });

  test('stops calling the AI once the daily cap is reached', async () => {
    const classify = vi.fn(async () => HIGH);
    const { store } = fakeStore({
      aiClassifiedSince: async () => 299,
      pendingMentions: async () => [pending('m1', 'a.example'), pending('m2', 'b.example')],
    });
    await runMonitor('visit', depsFor(store, { classify }));
    expect(classify).toHaveBeenCalledTimes(1);
  });

  test('stops classifying when the time budget is used up', async () => {
    const classify = vi.fn(async () => HIGH);
    let calls = 0;
    const now = () => new Date(NOW.getTime() + (calls++ > 3 ? 60_000 : 0));
    const { store } = fakeStore({
      pendingMentions: async () => Array.from({ length: 8 }, (_, i) => pending(`m${i}`, `s${i}.example`)),
    });
    await runMonitor('visit', depsFor(store, { classify, now }));
    expect(classify.mock.calls.length).toBeLessThan(8);
  });

  test('never stores a low score for a site with the brand in its domain, whatever the AI answers', async () => {
    const classify = vi.fn(
      async (): Promise<Classification> => ({ category: 'unrelated', riskScore: 0, riskLevel: 'low', reasons: ['x'] })
    );
    const { store, state } = fakeStore({ pendingMentions: async () => [pending('m1', 'joola-outlet.shop')] });
    await runMonitor('visit', depsFor(store, { classify }));
    expect(state.classified.get('m1')?.result).toMatchObject({ riskScore: 40, riskLevel: 'medium' });
  });

  test('counts a feed as failed and keeps the others when recording that failure also fails', async () => {
    const { store, state } = fakeStore({
      activeFeeds: async () => [
        { id: 'k1', rssUrl: 'feed-1' },
        { id: 'k2', rssUrl: 'feed-2' },
      ],
      recordFetch: async (_keywordId, result) => {
        if (!result.ok) throw new Error('record fetch: connection reset');
      },
    });
    const fetchFeed = async (rssUrl: string) => {
      if (rssUrl === 'feed-1') throw new Error('HTTP 500');
      return feedXml(['https://a.example/1']);
    };
    const result = await runMonitor('visit', depsFor(store, { fetchFeed }));
    expect(result).toMatchObject({ skipped: false, summary: { feedsFailed: 1, mentionsNew: 1 } });
    expect(state.saved).toHaveLength(1);
  });

  test('marks the run failed, with the reason, when the database fails mid-run', async () => {
    const { store, state } = fakeStore({
      saveMentions: async () => {
        throw new Error('save mentions: connection reset');
      },
    });
    const result = await runMonitor('visit', depsFor(store, { fetchFeed: async () => feedXml(['https://a.example/1']) }));
    expect(result).toMatchObject({ skipped: false, status: 'failed' });
    expect(state.finished[0]).toMatchObject({ status: 'failed', errorMessage: 'save mentions: connection reset' });
  });
});
