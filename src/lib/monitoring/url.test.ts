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

  test('encodes a kept parameter the same way with or without a tracking parameter', () => {
    const withTracking = normalizeUrl('https://shop.example/p?q=a%20b&utm_source=1');
    const without = normalizeUrl('https://shop.example/p?q=a%20b');
    expect(withTracking).toBe('https://shop.example/p?q=a%20b');
    expect(withTracking).toBe(without);
    expect(urlHash(withTracking ?? '')).toBe(urlHash(without ?? ''));
  });

  test('leaves punctuation in a kept parameter untouched', () => {
    expect(normalizeUrl('https://shop.example/p?id=a(b)*&utm_source=1')).toBe(
      normalizeUrl('https://shop.example/p?id=a(b)*')
    );
  });

  test('treats a trailing dot on the hostname as the same site', () => {
    expect(normalizeUrl('https://a.com./x')).toBe('https://a.com/x');
  });

  test('treats an empty query as no query', () => {
    expect(normalizeUrl('https://a.com/x?')).toBe('https://a.com/x');
  });

  test('preserves the order of the kept parameters', () => {
    expect(normalizeUrl('https://a.com/x?b=2&utm_medium=m&a=1&UTM_Source=s&c=3')).toBe(
      'https://a.com/x?b=2&a=1&c=3'
    );
  });

  test('keeps a parameter whose key is not valid percent-encoding', () => {
    expect(normalizeUrl('https://a.com/x?%zz=1&utm_source=s')).toBe('https://a.com/x?%zz=1');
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

  test('keeps the site name under a country suffix the shared suffix list does not know', () => {
    expect(siteOf('https://shop.joola-sale.com.cn/p')).toEqual({
      hostname: 'shop.joola-sale.com.cn',
      domain: 'joola-sale.com.cn',
    });
  });

  test('uses an IPv4 address as its own domain', () => {
    expect(siteOf('http://203.0.113.9/shop')).toEqual({ hostname: '203.0.113.9', domain: '203.0.113.9' });
  });

  test('returns null for something that is not a URL', () => {
    expect(siteOf('nope')).toBeNull();
  });
});
