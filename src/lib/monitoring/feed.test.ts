import { describe, expect, test } from 'vitest';
import { normalizeFeedUrl, parseAlertsFeed, stripHtml, unwrapGoogleRedirect } from './feed';

const FEED = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:idx="urn:atom-extension:indexing">
  <id>tag:google.com,2005:reader/user/01234567890123456789/state/com.google/alerts/12345678901234567890</id>
  <title>Google Alert - JOOLA</title>
  <link href="https://www.google.com/alerts/feeds/01234567890123456789/12345678901234567890" rel="self"/>
  <updated>2026-12-10T18:22:33Z</updated>
  <entry>
    <id>tag:google.com,2013:googlealerts/feed:111</id>
    <title type="html">&lt;b&gt;JOOLA&lt;/b&gt; Perseus paddle 70% off &amp;amp; free shipping</title>
    <link href="https://www.google.com/url?rct=j&amp;sa=t&amp;url=https://joola-outlet.shop/perseus?utm_source=ga&amp;ct=ga&amp;cd=CAIyGjQ&amp;usg=AOvVaw0abc"/>
    <published>2026-12-10T18:22:33Z</published>
    <updated>2026-12-10T18:22:33Z</updated>
    <content type="html">Buy &lt;b&gt;JOOLA&lt;/b&gt; paddles cheap&amp;nbsp;&amp;#39;today&amp;#39;</content>
    <author><name/></author>
  </entry>
  <entry>
    <id>tag:google.com,2013:googlealerts/feed:222</id>
    <title type="html">Tournament report</title>
    <link href="https://www.google.com/url?rct=j&amp;sa=t&amp;url=https://news.example.com/report&amp;ct=ga"/>
    <content type="html">A review.</content>
  </entry>
  <entry>
    <id>tag:google.com,2013:googlealerts/feed:333</id>
    <title type="html">Bad link</title>
    <link href="https://www.google.com/url?rct=j&amp;url=javascript:alert(1)"/>
    <published>2026-12-10T18:22:33Z</published>
    <content type="html">x</content>
  </entry>
</feed>`;

describe('normalizeFeedUrl', () => {
  test('accepts a Google Alerts feed link', () => {
    expect(normalizeFeedUrl(' https://www.google.com/alerts/feeds/0123/4567 ')).toBe(
      'https://www.google.com/alerts/feeds/0123/4567'
    );
  });

  test.each([
    'http://www.google.com/alerts/feeds/1/2',
    'https://www.google.com.evil.net/alerts/feeds/1/2',
    'https://evil.net/alerts/feeds/1/2',
    'https://www.google.com/alerts/feeds/1/2?next=https://evil.net',
    'https://www.google.com/url?url=https://evil.net',
    'https://user:pw@www.google.com/alerts/feeds/1/2',
    'https://www.google.com:8443/alerts/feeds/1/2',
    'https://169.254.169.254/alerts/feeds/1/2',
    'not a url',
    '',
  ])('rejects %s', (url) => {
    expect(normalizeFeedUrl(url)).toBeNull();
  });

  test.each(['https://www.google.com/alerts/feeds/1/2?', 'https://www.google.com/alerts/feeds/1/2#'])(
    'returns the canonical form the database accepts for %s',
    (url) => {
      expect(normalizeFeedUrl(url)).toBe('https://www.google.com/alerts/feeds/1/2');
    }
  );

  test('returns the www form for a bare google.com link', () => {
    expect(normalizeFeedUrl('https://google.com/alerts/feeds/1/2')).toBe(
      'https://www.google.com/alerts/feeds/1/2'
    );
  });
});

describe('unwrapGoogleRedirect', () => {
  test('returns the real address from the url parameter', () => {
    expect(
      unwrapGoogleRedirect('https://www.google.com/url?rct=j&sa=t&url=https://shop.example/p?id=1&ct=ga')
    ).toBe('https://shop.example/p?id=1');
  });

  test('passes through a link that is not a Google redirect', () => {
    expect(unwrapGoogleRedirect('https://shop.example/p')).toBe('https://shop.example/p');
  });

  test('rejects a non-http target', () => {
    expect(unwrapGoogleRedirect('https://www.google.com/url?url=javascript:alert(1)')).toBeNull();
  });

  test('rejects a redirect with no target', () => {
    expect(unwrapGoogleRedirect('https://www.google.com/url?rct=j')).toBeNull();
  });
});

describe('stripHtml', () => {
  test('removes tags, decodes entities and collapses whitespace', () => {
    expect(stripHtml('<b>JOOLA</b>&nbsp;paddle  &#39;new&#39; &amp; &#x27;hot&#x27;')).toBe(
      "JOOLA paddle 'new' & 'hot'"
    );
  });

  test('leaves an unknown entity as written', () => {
    expect(stripHtml('a &bogus; b')).toBe('a &bogus; b');
  });

  test('strips ordinary markup', () => {
    expect(stripHtml('<b>JOOLA</b> paddle')).toBe('JOOLA paddle');
  });

  test(
    'stays fast on a long run of unclosed angle brackets',
    () => {
      const input = '<'.repeat(200_000);
      const startedAt = performance.now();
      expect(stripHtml(input)).toBe(input);
      // The timeout argument cannot interrupt synchronous code, so assert the time too.
      expect(performance.now() - startedAt).toBeLessThan(2000);
    },
    2000
  );

  test.each(['x&#xD800;y', 'x&#57343;y'])('leaves the surrogate entity in %s undecoded', (input) => {
    expect(stripHtml(input)).toBe(input);
  });

  test('still decodes a valid astral entity', () => {
    expect(stripHtml('x&#x1F3D3;y')).toBe('x\u{1F3D3}y');
  });
});

describe('parseAlertsFeed', () => {
  const items = parseAlertsFeed(FEED);

  test('returns one item per entry with a usable link', () => {
    expect(items).toHaveLength(2);
  });

  test('unwraps the redirect and cleans the title and snippet', () => {
    expect(items[0]).toEqual({
      title: 'JOOLA Perseus paddle 70% off & free shipping',
      url: 'https://joola-outlet.shop/perseus?utm_source=ga',
      snippet: "Buy JOOLA paddles cheap 'today'",
      publishedAt: '2026-12-10T18:22:33Z',
    });
  });

  test('keeps a missing date as null instead of inventing one', () => {
    expect(items[1]?.publishedAt).toBeNull();
  });

  test('returns null for a date that has the right shape but is not a real date', () => {
    const bad = FEED.replace(
      '<published>2026-12-10T18:22:33Z</published>',
      '<published>2026-13-45T99:99:99Z</published>'
    );
    expect(parseAlertsFeed(bad)[0]?.publishedAt).toBeNull();
  });

  test('returns null for a day that does not exist in that month', () => {
    const bad = FEED.replace(
      '<published>2026-12-10T18:22:33Z</published>',
      '<published>2026-02-30T00:00:00Z</published>'
    );
    expect(parseAlertsFeed(bad)[0]?.publishedAt).toBeNull();
  });

  test('returns a leap day unchanged', () => {
    const leap = FEED.replace(
      '<published>2026-12-10T18:22:33Z</published>',
      '<published>2028-02-29T00:00:00Z</published>'
    );
    expect(parseAlertsFeed(leap)[0]?.publishedAt).toBe('2028-02-29T00:00:00Z');
  });

  test('returns null for 29 February in a year that is not a leap year', () => {
    const bad = FEED.replace(
      '<published>2026-12-10T18:22:33Z</published>',
      '<published>2027-02-29T00:00:00Z</published>'
    );
    expect(parseAlertsFeed(bad)[0]?.publishedAt).toBeNull();
  });

  test('returns a valid date exactly as the feed wrote it', () => {
    const offset = FEED.replace(
      '<published>2026-12-10T18:22:33Z</published>',
      '<published>2026-12-10T18:22:33+05:30</published>'
    );
    expect(parseAlertsFeed(offset)[0]?.publishedAt).toBe('2026-12-10T18:22:33+05:30');
  });

  test('handles a feed with a single entry', () => {
    const one = FEED.replace(/<entry>[\s\S]*<\/entry>/, '<entry><title>t</title><link href="https://a.example/x"/></entry>');
    expect(parseAlertsFeed(one)).toHaveLength(1);
  });

  test('returns an empty list for a feed with no entries', () => {
    expect(parseAlertsFeed(FEED.replace(/<entry>[\s\S]*<\/entry>/, ''))).toEqual([]);
  });

  test('throws when the response is not a feed, so the failure is visible', () => {
    expect(() => parseAlertsFeed('<html><body>Sign in</body></html>')).toThrow(/not a Google Alerts/i);
  });
});
