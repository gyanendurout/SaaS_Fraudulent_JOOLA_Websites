/**
 * Review workflow: New → In review → a decision → Resolved.
 *
 * A reviewer may skip "In review", and may reopen a decision that turned out to
 * be wrong. No dependencies, so client components can import this file.
 */

export const STATUSES = [
  'new',
  'in_review',
  'confirmed_infringement',
  'false_positive',
  'ignored',
  'resolved',
] as const;

export type MentionStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<MentionStatus, string> = {
  new: 'New',
  in_review: 'In review',
  confirmed_infringement: 'Confirmed infringement',
  false_positive: 'False positive',
  ignored: 'Ignored',
  resolved: 'Resolved',
};

const TRANSITIONS: Record<MentionStatus, readonly MentionStatus[]> = {
  new: ['in_review', 'confirmed_infringement', 'false_positive', 'ignored'],
  in_review: ['confirmed_infringement', 'false_positive', 'ignored'],
  confirmed_infringement: ['resolved', 'in_review'],
  false_positive: ['resolved', 'in_review'],
  ignored: ['resolved', 'in_review'],
  resolved: ['in_review'],
};

export function allowedTransitions(from: MentionStatus): readonly MentionStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(from: MentionStatus, to: MentionStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function isStatus(value: unknown): value is MentionStatus {
  return typeof value === 'string' && (STATUSES as readonly string[]).includes(value);
}
