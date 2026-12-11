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
  'taobao.com', 'tmall.com', '1688.com', 'jd.com',
  'shopee.sg', 'shopee.com.my', 'shopee.ph', 'shopee.co.th', 'shopee.vn', 'shopee.co.id',
  'lazada.sg', 'lazada.com.my', 'lazada.com.ph', 'lazada.co.th', 'lazada.vn', 'lazada.co.id',
  'tokopedia.com', 'carousell.sg', 'carousell.com',
  // social and video
  'facebook.com', 'instagram.com', 'threads.net', 'youtube.com', 'tiktok.com',
  'reddit.com', 'x.com', 'twitter.com', 'pinterest.com', 'linkedin.com',
  'tumblr.com', 'linktr.ee', 't.me',
  // hosted shops and sites
  'myshopify.com', 'blogspot.com', 'wordpress.com', 'wixsite.com', 'weebly.com',
  'github.io', 'medium.com',
  'google.com', 'shopify.com', 'wix.com', 'squarespace.com', 'godaddysites.com',
  'netlify.app', 'vercel.app', 'pages.dev', 'web.app',
];

// Platforms that run on many country domains (amazon.com.br, ebay.fr, shopee.tw).
// The first group is empty when the hostname is the platform's own domain.
const MULTI_COUNTRY_PLATFORM =
  /(^|\.)(amazon|ebay|blogspot|shopee|lazada)\.(?:com|[a-z]{2}|(?:com|co)\.[a-z]{2})$/;

export function isPlatformHost(hostname: string): boolean {
  return (
    PLATFORM_HOSTS.some((platform) => hostMatches(hostname, platform)) ||
    MULTI_COUNTRY_PLATFORM.test(hostname.toLowerCase().replace(/\.$/, ''))
  );
}

const COUNTRY_SUFFIX = /^(?:com|co|net|org|gov|edu|ac|or|ne|go)\.[a-z]{2}$/;

/**
 * True for a second-level country suffix such as com.cn or co.za: a registry,
 * not a site. The shared suffix list in domain-match.ts is short and misses
 * most of these, so they are recognised here by shape.
 */
export function isCountrySuffix(domain: string): boolean {
  return COUNTRY_SUFFIX.test(domain);
}

/** True when `domain` is a platform's own registrable domain, not a site hosted on one. */
export function isPlatformRoot(domain: string): boolean {
  const host = domain.toLowerCase().replace(/\.$/, '');
  return PLATFORM_HOSTS.includes(host) || MULTI_COUNTRY_PLATFORM.exec(host)?.[1] === '';
}
