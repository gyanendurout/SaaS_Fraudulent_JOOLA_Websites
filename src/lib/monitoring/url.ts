/**
 * URL identity for mentions. "The same URL is saved only once" depends on two
 * links to one page producing one hash, so tracking noise is removed first.
 *
 * Server-only: imports node:crypto. Do not import from a client component.
 */

import { createHash } from 'node:crypto';
import { parseHost, splitDomain } from '@/lib/domain-match';

const TRACKING_PARAM = /^(utm_[a-z]+|gclid|fbclid|msclkid|mc_cid|mc_eid)$/i;
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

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
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
  }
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
  return host && parts ? { hostname: host, domain: parts.registrableDomain } : null;
}
