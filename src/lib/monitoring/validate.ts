/**
 * Validation for the three write forms. The app has no login, so every form is
 * an untrusted input. Server actions call these before touching the database.
 * Error messages are shown to the reviewer as written.
 */

import { parseHost, splitDomain } from '@/lib/domain-match';
import { normalizeFeedUrl } from './feed';
import { isUuid } from './filters';
import { isCountrySuffix, isPlatformRoot, type SafeKind } from './safe-list';
import { isStatus, type MentionStatus } from './status';
import { stripControl } from './text';

export const KEYWORD_KINDS = ['brand', 'product', 'misspelling', 'risk_phrase'] as const;
export type KeywordKind = (typeof KEYWORD_KINDS)[number];

export const KEYWORD_KIND_LABEL: Record<KeywordKind, string> = {
  brand: 'Brand',
  product: 'Product',
  misspelling: 'Misspelling',
  risk_phrase: 'Risk phrase',
};

export const SAFE_KIND_LABEL: Record<SafeKind, string> = {
  official: 'Official JOOLA site',
  authorized_reseller: 'Authorised reseller',
};

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const MAX_NOTE_LENGTH = 2000;
const MAX_SAFE_NOTE_LENGTH = 200;
const IPV4_ADDRESS = /^\d+(\.\d+){3}$/;

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error };
}

function text(value: unknown): string {
  return typeof value === 'string' ? stripControl(value).trim() : '';
}

export interface KeywordInput {
  id: string | null;
  term: string;
  kind: KeywordKind;
  rssUrl: string | null;
  isActive: boolean;
}

export function validateKeyword(raw: {
  id?: unknown;
  term?: unknown;
  kind?: unknown;
  rssUrl?: unknown;
  isActive?: unknown;
}): Result<KeywordInput> {
  const idText = text(raw.id);
  if (idText && !isUuid(idText)) return fail('Unknown keyword.');

  const term = text(raw.term).replace(/\s+/g, ' ');
  if (term.length < 2 || term.length > 80) return fail('The keyword must be 2 to 80 characters.');

  if (!(KEYWORD_KINDS as readonly unknown[]).includes(raw.kind)) return fail('Choose a keyword type.');

  const rssText = text(raw.rssUrl);
  const rssUrl = rssText ? normalizeFeedUrl(rssText) : null;
  if (rssText && !rssUrl) {
    return fail(
      'The feed link must be a Google Alerts RSS link, like https://www.google.com/alerts/feeds/123/456.'
    );
  }

  return {
    ok: true,
    value: { id: idText || null, term, kind: raw.kind as KeywordKind, rssUrl, isActive: raw.isActive === true },
  };
}

export interface SafeDomainInput {
  domain: string;
  kind: SafeKind;
  note: string | null;
}

export function validateSafeDomain(raw: { domain?: unknown; kind?: unknown; note?: unknown }): Result<SafeDomainInput> {
  const host = parseHost(text(raw.domain));
  const domain = host?.replace(/^www\./, '') ?? '';
  if (!domain || IPV4_ADDRESS.test(domain) || !splitDomain(domain) || isCountrySuffix(domain)) {
    return fail('Enter a domain such as joola.com.');
  }

  if (isPlatformRoot(domain)) {
    return fail('A whole marketplace or social platform cannot be put on the safe list.');
  }
  if (raw.kind !== 'official' && raw.kind !== 'authorized_reseller') {
    return fail('Choose whether this is an official site or an authorised reseller.');
  }

  const note = text(raw.note).slice(0, MAX_SAFE_NOTE_LENGTH);
  return { ok: true, value: { domain, kind: raw.kind, note: note || null } };
}

export interface StatusChangeInput {
  id: string;
  to: MentionStatus;
  note: string | null;
}

export function validateStatusChange(raw: { id?: unknown; to?: unknown; note?: unknown }): Result<StatusChangeInput> {
  if (!isUuid(raw.id)) return fail('Unknown mention.');
  if (!isStatus(raw.to)) return fail('Choose a status.');

  const note = text(raw.note);
  if (note.length > MAX_NOTE_LENGTH) return fail('The note must be 2,000 characters or fewer.');

  return { ok: true, value: { id: raw.id, to: raw.to, note: note || null } };
}
