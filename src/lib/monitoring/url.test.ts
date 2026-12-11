import { describe, expect, test } from 'vitest';
import { normalizeUrl, siteOf, urlHash } from './url';

describe('normalizeUrl', () => {
  test('lowercases the host, drops the fragment and tracking parameters', () => {
    expect(normalizeUrl('HTTPS://Shop.Example.COM/Path?utm_source=ga&id=2&fbclid=x#top')).toBe(
      'https://shop.example.com/Path?id=2'
    );
  });

  test('treats a trailing slash as the same page', () => {
    expect(normalizeUrl('https://a.example/x/')).toBe(normalizeUrl('https://a.example/x'));
  });

  test('keeps a parameter that merely contains "utm"', () => {
    expect(normalizeUrl('https://a.example/?autumn=1')).toBe('https://a.example/?autumn=1');
  });

  test.each(['javascript:alert(1)', 'ftp://a.example/x', 'not a url', ''])('rejects %s', (raw) => {
    expect(normalizeUrl(raw)).toBeNull();
  });
});

describe('urlHash', () => {
  test('is a stable sha256 hex digest', () => {
    expect(urlHash('https://a.example/x')).toMatch(/^[0-9a-f]{64}$/);
    expect(urlHash('https://a.example/x')).toBe(urlHash('https://a.example/x'));
    expect(urlHash('https://a.example/x')).not.toBe(urlHash('https://a.example/y'));
  });
});

describe('siteOf', () => {
  test('returns the hostname and the registrable domain', () => {
    expect(siteOf('https://shop.bad-site.co.uk/p')).toEqual({
      hostname: 'shop.bad-site.co.uk',
      domain: 'bad-site.co.uk',
    });
  });

  test('uses an IPv4 address as its own domain', () => {
    expect(siteOf('http://203.0.113.9/shop')).toEqual({ hostname: '203.0.113.9', domain: '203.0.113.9' });
  });

  test('returns null for something that is not a URL', () => {
    expect(siteOf('nope')).toBeNull();
  });
});
