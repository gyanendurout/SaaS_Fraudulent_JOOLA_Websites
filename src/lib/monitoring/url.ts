/**
 * URL identity for mentions. "The same URL is saved only once" depends on two
 * links to one page producing one hash, so tracking noise is removed first.
 *
 * Server-only: imports node:crypto. Do not import from a client component.
 */

import { createHash } from 'node:crypto';
import { parseHost, splitDomain } from '@/lib/domain-match';
import { isCountrySuffix } from './safe-list';

const TRACKING_PARAM = /^(utm_[a-z]+|gclid|fbclid|msclkid|mc_cid|mc_eid)$/i;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

function isTrackingPair(pair: string): boolean {
  const rawKey = pair.split('=')[0] ?? '';
  let key = rawKey;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    // Malformed percent-encoding: compare the key as written.
  }
  return TRACKING_PARAM.test(key);
}

export function normalizeUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  url.hash = '';
  url.username = '';
  url.password = '';
  url.hostname = url.hostname.replace(/\.$/, '');
  // Filter the raw query text: searchParams.delete() re-encodes every kept pair.
  url.search = url.search
    .slice(1)
    .split('&')
    .filter((pair) => !isTrackingPair(pair))
    .join('&');
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.href;
}

export function urlHash(normalizedUrl: string): string {
  return createHash('sha256').update(normalizedUrl).digest('hex');
}

export function siteOf(url: string): { hostname: string; domain: string } | null {
  let hostname: string;
  try {
    hostname = new URL(url).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }
  if (IPV4.test(hostname)) return { hostname, domain: hostname };

  const host = parseHost(hostname);
  const parts = host ? splitDomain(host) : null;
  if (!host || !parts) return null;

  // The shared suffix list is short. Without this, shop.example.com.cn would be
  // filed under "com.cn" together with every other site in that country.
  const domain =
    isCountrySuffix(parts.registrableDomain) && parts.subdomains.length > 0
      ? `${parts.subdomains[parts.subdomains.length - 1]}.${parts.registrableDomain}`
      : parts.registrableDomain;
  return { hostname: host, domain };
}
