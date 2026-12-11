import { describe, expect, test } from 'vitest';
import { isPlatformHost, matchSafeDomain, type SafeDomain } from './safe-list';

const LIST: SafeDomain[] = [
  { domain: 'joola.com', kind: 'official' },
  { domain: 'pickleballcentral.com', kind: 'authorized_reseller' },
];

describe('matchSafeDomain', () => {
  test('matches the domain itself', () => {
    expect(matchSafeDomain('joola.com', LIST)?.kind).toBe('official');
  });

  test('matches a subdomain', () => {
    expect(matchSafeDomain('Shop.JOOLA.com.', LIST)?.kind).toBe('official');
  });

  test('returns the reseller kind', () => {
    expect(matchSafeDomain('www.pickleballcentral.com', LIST)?.kind).toBe('authorized_reseller');
  });

  test.each(['notjoola.com', 'joola.com.evil.net', 'joola-outlet.shop', 'joola.co'])(
    'does not match the lookalike %s',
    (host) => {
      expect(matchSafeDomain(host, LIST)).toBeNull();
    }
  );
});

describe('isPlatformHost', () => {
  test.each(['amazon.com', 'www.amazon.com', 'fake-joola.myshopify.com', 'm.facebook.com'])(
    'treats %s as a platform',
    (host) => {
      expect(isPlatformHost(host)).toBe(true);
    }
  );

  test.each(['amazon.com.evil.net', 'notamazon.com', 'joola-outlet.shop'])(
    'does not treat %s as a platform',
    (host) => {
      expect(isPlatformHost(host)).toBe(false);
    }
  );
});
