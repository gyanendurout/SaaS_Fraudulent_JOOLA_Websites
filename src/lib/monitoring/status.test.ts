import { describe, expect, test } from 'vitest';
import { STATUS_LABEL, STATUSES, allowedTransitions, canTransition, isStatus } from './status';

describe('status transitions', () => {
  test('a new mention can go to review or straight to a decision', () => {
    expect(allowedTransitions('new')).toEqual([
      'in_review',
      'confirmed_infringement',
      'false_positive',
      'ignored',
    ]);
  });

  test('a decision can be resolved or reopened', () => {
    for (const decision of ['confirmed_infringement', 'false_positive', 'ignored'] as const) {
      expect(canTransition(decision, 'resolved')).toBe(true);
      expect(canTransition(decision, 'in_review')).toBe(true);
    }
  });

  test('a new mention cannot be resolved without a decision', () => {
    expect(canTransition('new', 'resolved')).toBe(false);
  });

  test('nothing returns to new', () => {
    for (const from of STATUSES) expect(canTransition(from, 'new')).toBe(false);
  });

  test('a resolved mention can only be reopened', () => {
    expect(allowedTransitions('resolved')).toEqual(['in_review']);
  });
});

describe('isStatus', () => {
  test('accepts known values only', () => {
    expect(isStatus('in_review')).toBe(true);
    expect(isStatus('deleted')).toBe(false);
    expect(isStatus(undefined)).toBe(false);
  });
});

test('every status has a label', () => {
  for (const status of STATUSES) expect(STATUS_LABEL[status]).toBeTruthy();
});
