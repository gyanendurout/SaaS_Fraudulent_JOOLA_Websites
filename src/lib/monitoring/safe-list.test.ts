import { describe, expect, test } from 'vitest';
import { isPlatformHost, isPlatformRoot, matchSafeDomain, type SafeDomain } from './safe-list';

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

  test.each([
    'sites.google.com',
    'joola-x.vercel.app',
    'x.shopify.com',
    'joola.wix.com',
    'joola.squarespace.com',
    'joola.tumblr.com',
    'joola.netlify.app',
    'joola.pages.dev',
    'joola.web.app',
    'joola.godaddysites.com',
    'linktr.ee',
    't.me',
    'joola.taobao.com',
    'joola.tmall.com',
    'detail.1688.com',
    'item.jd.com',
  ])('treats the hosted site or marketplace %s as a platform', (host) => {
    expect(isPlatformHost(host)).toBe(true);
  });

  test.each(['www.amazon.com.br', 'amazon.es', 'ebay.fr', 'blog.blogspot.co.uk', 'shopee.tw', 'WWW.Amazon.com.BR.'])(
    'treats %s as a platform on any country domain',
    (host) => {
      expect(isPlatformHost(host)).toBe(true);
    }
  );

  test.each(['amazon.shop', 'amazon-deals.com', 'myamazon.com', 'amazon.evil.com', 'joola.com'])(
    'does not treat the lookalike or unrelated host %s as a platform',
    (host) => {
      expect(isPlatformHost(host)).toBe(false);
    }
  );
});

describe('isPlatformRoot', () => {
  test.each(['amazon.com', 'google.com', 'myshopify.com', 'amazon.com.br', 'blogspot.co.uk', 'shopee.tw', 'Amazon.ES.'])(
    'is true for the platform\'s own domain %s',
    (domain) => {
      expect(isPlatformRoot(domain)).toBe(true);
    }
  );

  test.each(['someshop.myshopify.com', 'www.amazon.com.br', 'blog.blogspot.co.uk', 'amazon.shop', 'joola.com'])(
    'is false for %s',
    (domain) => {
      expect(isPlatformRoot(domain)).toBe(false);
    }
  );
});
