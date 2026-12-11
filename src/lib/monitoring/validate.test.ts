import { describe, expect, test } from 'vitest';
import { validateKeyword, validateSafeDomain, validateStatusChange } from './validate';

const ID = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b';
const FEED = 'https://www.google.com/alerts/feeds/123/456';

describe('validateKeyword', () => {
  test('accepts a new keyword without a feed link', () => {
    expect(validateKeyword({ term: '  JOOLA outlet ', kind: 'risk_phrase', isActive: true })).toEqual({
      ok: true,
      value: { id: null, term: 'JOOLA outlet', kind: 'risk_phrase', rssUrl: null, isActive: true },
    });
  });

  test('accepts an edit with a feed link', () => {
    const result = validateKeyword({ id: ID, term: 'JOOLA', kind: 'brand', rssUrl: FEED, isActive: false });
    expect(result).toEqual({
      ok: true,
      value: { id: ID, term: 'JOOLA', kind: 'brand', rssUrl: FEED, isActive: false },
    });
  });

  test('rejects a feed link that is not Google Alerts', () => {
    const result = validateKeyword({ term: 'JOOLA', kind: 'brand', rssUrl: 'https://evil.net/feed' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/google alerts/i);
  });

  test('removes control characters from the keyword before it is saved', () => {
    const result = validateKeyword({ term: 'ab\u0000c', kind: 'brand' });
    expect(result.ok && result.value.term).toBe('abc');
  });

  test('saves a keyword containing a line break with a single space', () => {
    const result = validateKeyword({ term: 'JOOLA \r\n\t outlet', kind: 'risk_phrase' });
    expect(result.ok && result.value.term).toBe('JOOLA outlet');
  });

  test.each([
    [{ term: '\u200B\u200B', kind: 'brand' }, /2 to 80/],
    [{ term: 'J', kind: 'brand' }, /2 to 80/],
    [{ term: 'x'.repeat(81), kind: 'brand' }, /2 to 80/],
    [{ term: 'JOOLA', kind: 'slogan' }, /type/i],
    [{ id: 'abc', term: 'JOOLA', kind: 'brand' }, /unknown keyword/i],
  ])('rejects %j', (input, message) => {
    const result = validateKeyword(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(message);
  });
});

describe('validateSafeDomain', () => {
  test('reduces a pasted URL to a host without www', () => {
    expect(validateSafeDomain({ domain: 'https://www.PickleballCentral.com/joola', kind: 'authorized_reseller' })).toEqual({
      ok: true,
      value: { domain: 'pickleballcentral.com', kind: 'authorized_reseller', note: null },
    });
  });

  test.each(['com.cn', 'co.za', 'net.pk', 'org.ar'])(
    'refuses the country suffix %s, which would cover every site under it',
    (domain) => {
      expect(validateSafeDomain({ domain, kind: 'official' })).toEqual({
        ok: false,
        error: 'Enter a domain such as joola.com.',
      });
    }
  );

  test('accepts one site under a country suffix', () => {
    expect(validateSafeDomain({ domain: 'joola.com.cn', kind: 'official' })).toEqual({
      ok: true,
      value: { domain: 'joola.com.cn', kind: 'official', note: null },
    });
  });

  test('keeps a subdomain, so one shop on a shared host can be listed', () => {
    const result = validateSafeDomain({ domain: 'joola.tmall.example', kind: 'official', note: ' flagship ' });
    expect(result).toEqual({
      ok: true,
      value: { domain: 'joola.tmall.example', kind: 'official', note: 'flagship' },
    });
  });

  test('accepts one shop on a hosted-shop platform', () => {
    expect(validateSafeDomain({ domain: 'someshop.myshopify.com', kind: 'authorized_reseller' })).toEqual({
      ok: true,
      value: { domain: 'someshop.myshopify.com', kind: 'authorized_reseller', note: null },
    });
  });

  test('removes control characters from the safe-list note', () => {
    const result = validateSafeDomain({ domain: 'joola.com', kind: 'official', note: 'a\u0000b' });
    expect(result.ok && result.value.note).toBe('ab');
  });

  test.each([
    [{ domain: 'amazon.com', kind: 'authorized_reseller' }, /platform/i],
    [{ domain: 'amazon.com.br', kind: 'authorized_reseller' }, /platform/i],
    [{ domain: 'google.com', kind: 'official' }, /platform/i],
    [{ domain: 'co.uk', kind: 'official' }, /enter a domain/i],
    [{ domain: '1.2.3.4', kind: 'official' }, /enter a domain/i],
    [{ domain: 'not a domain', kind: 'official' }, /enter a domain/i],
    [{ domain: 'joola.com', kind: 'friend' }, /choose/i],
  ])('rejects %j', (input, message) => {
    const result = validateSafeDomain(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(message);
  });
});

describe('validateStatusChange', () => {
  test('accepts a status with a trimmed note', () => {
    expect(validateStatusChange({ id: ID, to: 'in_review', note: '  checking  ' })).toEqual({
      ok: true,
      value: { id: ID, to: 'in_review', note: 'checking' },
    });
  });

  test('removes control characters from the note', () => {
    const result = validateStatusChange({ id: ID, to: 'in_review', note: 'a\u0000b' });
    expect(result.ok && result.value.note).toBe('ab');
  });

  test('treats a blank note as no note', () => {
    const result = validateStatusChange({ id: ID, to: 'ignored', note: '   ' });
    expect(result.ok && result.value.note).toBeNull();
  });

  test.each([
    [{ id: 'x', to: 'in_review' }, /unknown mention/i],
    [{ id: ID, to: 'deleted' }, /status/i],
    [{ id: ID, to: 'ignored', note: 'x'.repeat(2001) }, /2,000/],
  ])('rejects %j', (input, message) => {
    const result = validateStatusChange(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(message);
  });
});
