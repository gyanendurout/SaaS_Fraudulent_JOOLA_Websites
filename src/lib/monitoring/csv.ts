/**
 * CSV export (R8).
 *
 * Titles, snippets and notes are untrusted text that a reviewer will open in a
 * spreadsheet. A cell beginning with = + - @ would be run as a formula, so
 * those are prefixed with an apostrophe.
 */

import { isoDay } from '@/lib/dates';
import { CATEGORY_LABEL } from './classify';
import { STATUS_LABEL } from './status';
import type { Mention } from './types';

type Cell = string | number | null;

export function csvCell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const HEADER = [
  'URL',
  'Domain',
  'Date found',
  'Published',
  'Risk level',
  'Risk score',
  'Category',
  'Reasons',
  'Status',
  'Notes',
];

export function mentionsToCsv(mentions: Mention[]): string {
  return toCsv(
    HEADER,
    mentions.map((m) => [
      m.url,
      m.domain,
      isoDay(m.firstSeenAt, ''),
      isoDay(m.publishedAt, ''),
      m.riskLevel ?? 'unclassified',
      m.riskScore,
      m.category ? CATEGORY_LABEL[m.category] : null,
      m.reasons.join('; '),
      STATUS_LABEL[m.status],
      m.reviewerNote,
    ])
  );
}
