/**
 * Two host lists with opposite meanings.
 *
 *   Safe list  — official JOOLA sites and authorised resellers. Never risky.
 *   Platforms  — marketplaces, social networks and hosted-shop providers. A
 *                listing there can be infringing, but the platform's own domain
 *                must never be added to the tracked-domain list.
 */

export type SafeKind = 'official' | 'authorized_reseller';

export interface SafeDomain {
  domain: string;
  kind: SafeKind;
}

function hostMatches(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return host === domain || host.endsWith(`.${domain}`);
}

export function matchSafeDomain(hostname: string, list: readonly SafeDomain[]): SafeDomain | null {
  return list.find((entry) => hostMatches(hostname, entry.domain)) ?? null;
}

export const PLATFORM_HOSTS: readonly string[] = [
  // marketplaces
  'amazon.com', 'amazon.co.uk', 'amazon.de', 'amazon.fr', 'amazon.in', 'amazon.ca',
  'amazon.com.au', 'amazon.sg', 'amazon.co.jp',
  'ebay.com', 'ebay.co.uk', 'ebay.de', 'ebay.com.au',
  'aliexpress.com', 'alibaba.com', 'dhgate.com', 'temu.com', 'made-in-china.com',
  'walmart.com', 'etsy.com', 'mercari.com', 'flipkart.com',
  'shopee.sg', 'shopee.com.my', 'shopee.ph', 'shopee.co.th', 'shopee.vn', 'shopee.co.id',
  'lazada.sg', 'lazada.com.my', 'lazada.com.ph', 'lazada.co.th', 'lazada.vn', 'lazada.co.id',
  'tokopedia.com', 'carousell.sg', 'carousell.com',
  // social and video
  'facebook.com', 'instagram.com', 'threads.net', 'youtube.com', 'tiktok.com',
  'reddit.com', 'x.com', 'twitter.com', 'pinterest.com', 'linkedin.com',
  // hosted shops and sites
  'myshopify.com', 'blogspot.com', 'wordpress.com', 'wixsite.com', 'weebly.com',
  'github.io', 'medium.com',
];

export function isPlatformHost(hostname: string): boolean {
  return PLATFORM_HOSTS.some((platform) => hostMatches(hostname, platform));
}
