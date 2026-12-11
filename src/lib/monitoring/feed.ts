/**
 * Google Alerts RSS (Atom) parsing.
 *
 * Feed links are restricted to google.com/alerts/feeds/<id>/<id>. That is what
 * stops the server-side fetcher being pointed at an arbitrary host — the app is
 * public and has no login, so the Keywords form is an untrusted input.
 */

import { XMLParser } from 'fast-xml-parser';

export interface FeedItem {
  title: string;
  url: string;
  snippet: string;
  /** From the feed. Null when the feed gives no usable date — never invented. */
  publishedAt: string | null;
}

const FEED_HOSTS = new Set(['www.google.com', 'google.com']);
const FEED_PATH = /^\/alerts\/feeds\/\d+\/\d+$/;
const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}/;

/** The canonical feed link, or null if it is not a Google Alerts feed. */
export function normalizeFeedUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const allowed =
    url.protocol === 'https:' &&
    FEED_HOSTS.has(url.hostname) &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    url.search === '' &&
    url.hash === '' &&
    FEED_PATH.test(url.pathname);
  return allowed ? `https://www.google.com${url.pathname}` : null;
}

/** Google Alerts wraps every result in a redirect; the real address is `url`. */
export function unwrapGoogleRedirect(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const isRedirect = /(^|\.)google\.com$/.test(url.hostname) && url.pathname === '/url';
  const target = isRedirect ? (url.searchParams.get('url') ?? url.searchParams.get('q')) : href;
  if (!target) return null;
  try {
    const parsed = new URL(target);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntity(match: string, body: string): string {
  if (body.startsWith('#')) {
    const isHex = body[1] === 'x' || body[1] === 'X';
    const code = Number.parseInt(body.slice(isHex ? 2 : 1), isHex ? 16 : 10);
    const isSurrogate = code >= 0xd800 && code <= 0xdfff;
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff && !isSurrogate
      ? String.fromCodePoint(code)
      : match;
  }
  return NAMED_ENTITIES[body.toLowerCase()] ?? match;
}

/** Plain text from the HTML fragments Google puts in titles and snippets. */
export function stripHtml(input: string): string {
  return input
    .replace(/<[^<>]*>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, decodeEntity)
    .replace(/\s+/g, ' ')
    .trim();
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  // Keep every value a string: a title of "2026" must not become a number.
  parseTagValue: false,
  parseAttributeValue: false,
  // A feed with one entry would otherwise parse to an object, not an array.
  isArray: (_name, jpath) => jpath === 'feed.entry',
});

function textOf(node: unknown): string {
  if (typeof node === 'string') return node;
  if (node && typeof node === 'object' && '#text' in node) {
    return String((node as Record<string, unknown>)['#text'] ?? '');
  }
  return '';
}

function hrefOf(node: unknown): string {
  const link = Array.isArray(node) ? node[0] : node;
  if (link && typeof link === 'object' && '@_href' in link) {
    return String((link as Record<string, unknown>)['@_href'] ?? '');
  }
  return '';
}

/**
 * Date.parse alone is not enough: it rolls 30 February over to March, and
 * Postgres would reject the original string.
 */
function isRealTimestamp(value: string): boolean {
  const match = ISO_TIMESTAMP.exec(value);
  if (!match || Number.isNaN(Date.parse(value))) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * @throws when the response is not an Atom feed. A login page or an error page
 *   must surface as a failed fetch, not as "zero new mentions".
 */
export function parseAlertsFeed(xml: string): FeedItem[] {
  const doc = parser.parse(xml) as { feed?: { entry?: Array<Record<string, unknown>> } };
  if (!doc.feed || typeof doc.feed !== 'object') {
    throw new Error('Response is not a Google Alerts feed');
  }

  const items: FeedItem[] = [];
  for (const entry of doc.feed.entry ?? []) {
    const url = unwrapGoogleRedirect(hrefOf(entry.link));
    if (!url) continue;
    const published = textOf(entry.published) || textOf(entry.updated);
    items.push({
      title: stripHtml(textOf(entry.title)),
      url,
      snippet: stripHtml(textOf(entry.content)),
      publishedAt: isRealTimestamp(published) ? published : null,
    });
  }
  return items;
}
