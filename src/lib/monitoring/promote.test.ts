import { describe, expect, test } from 'vitest';
import { planPromotion } from './promote';
import type { SafeDomain } from './safe-list';

const SAFE: SafeDomain[] = [{ domain: 'joola.com', kind: 'official' }];
const TODAY = '2026-12-11';

describe('planPromotion', () => {
  test('adds an ordinary site as a suspect found by web search', () => {
    const plan = planPromotion(
      { url: 'https://shop.joola-outlet.shop/p', domain: 'joola-outlet.shop', hostname: 'shop.joola-outlet.shop' },
      SAFE,
      TODAY
    );
    expect(plan).toEqual({
      action: 'add',
      row: {
        domain: 'joola-outlet.shop',
        hostname: 'shop.joola-outlet.shop',
        match_kind: 'prefix',
        classification: 'suspect',
        discovery_source: 'web_search',
        is_live: true,
        notes:
          'Marked "Confirmed infringement" by a reviewer in Brand monitoring on 2026-12-11. ' +
          'This is a reviewer\'s judgement of a web page, not a verified test purchase. ' +
          'Found by Google Alerts, not by the DNS sweep. Mention: https://shop.joola-outlet.shop/p',
      },
    });
  });

  test('never claims confirmed fraud', () => {
    const plan = planPromotion({ url: 'https://x.example/', domain: 'x.example', hostname: 'x.example' }, SAFE, TODAY);
    expect(plan.action === 'add' && plan.row.classification).toBe('suspect');
  });

  test('uses match kind "manual" when the brand is not in the registrable domain', () => {
    const plan = planPromotion(
      { url: 'https://joola.cheap-shop.example/', domain: 'cheap-shop.example', hostname: 'joola.cheap-shop.example' },
      SAFE,
      TODAY
    );
    expect(plan.action === 'add' && plan.row.match_kind).toBe('manual');
  });

  test('does not add a marketplace or social platform', () => {
    expect(
      planPromotion({ url: 'https://www.amazon.com/dp/1', domain: 'amazon.com', hostname: 'www.amazon.com' }, SAFE, TODAY)
    ).toEqual({ action: 'skip', reason: 'platform' });
  });

  test.each([
    ['sites.google.com', 'google.com'],
    ['joola-x.vercel.app', 'vercel.app'],
    ['x.shopify.com', 'shopify.com'],
    ['www.amazon.com.br', 'amazon.com.br'],
    ['blog.blogspot.co.uk', 'blogspot.co.uk'],
  ])('does not add the platform host %s', (hostname, domain) => {
    expect(planPromotion({ url: `https://${hostname}/joola`, domain, hostname }, SAFE, TODAY)).toEqual({
      action: 'skip',
      reason: 'platform',
    });
  });

  test('does not add a safe-listed site', () => {
    expect(
      planPromotion({ url: 'https://joola.com/x', domain: 'joola.com', hostname: 'joola.com' }, SAFE, TODAY)
    ).toEqual({ action: 'skip', reason: 'safe_listed' });
  });
});
