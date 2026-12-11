'use server';

/**
 * Every write in the brand monitoring module goes through this file.
 *
 * There is no login in Phase 1 (owner decision, 2026-12-11), so these actions
 * are callable by anyone who can reach the site. If an access check is added
 * later, THIS is the one place it has to go — a check in a page or layout does
 * not protect a server action.
 *
 * A "use server" file may only export async functions.
 */

import { revalidatePath } from 'next/cache';
import {
  addSafeDomain,
  changeMentionStatus,
  monitoringDb,
  removeSafeDomain,
  saveKeyword,
  type PromotionOutcome,
} from '@/data/monitoring-store';
import { isUuid } from '@/lib/monitoring/filters';
import type { FormState } from '@/lib/monitoring/types';
import { validateKeyword, validateSafeDomain, validateStatusChange } from '@/lib/monitoring/validate';

const NO_DATABASE: FormState = { ok: false, message: 'The database is not connected, so nothing was saved.' };
const FAILED: FormState = { ok: false, message: 'Something went wrong and nothing was saved. Please try again.' };

const PROMOTION_MESSAGE: Record<NonNullable<PromotionOutcome>, string> = {
  added: 'Saved. The site was added to Tracked domains.',
  already_listed: 'Saved. The site was already in Tracked domains.',
  skipped_platform: 'Saved. The page is on a marketplace or social platform, so no domain was added.',
  skipped_safe_listed: 'Saved. The site is on the safe list, so no domain was added.',
};

export async function saveKeywordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateKeyword({
    id: formData.get('id'),
    term: formData.get('term'),
    kind: formData.get('kind'),
    rssUrl: formData.get('rssUrl'),
    isActive: formData.get('isActive') === 'on',
  });
  if (!parsed.ok) return { ok: false, message: parsed.error };

  const db = monitoringDb();
  if (!db) return NO_DATABASE;

  try {
    const saved = await saveKeyword(db, parsed.value);
    if (!saved.ok) return { ok: false, message: saved.error };
  } catch (error) {
    console.error('[monitoring] save keyword failed', error);
    return FAILED;
  }

  revalidatePath('/monitoring', 'layout');
  return { ok: true, message: parsed.value.id ? 'Keyword updated.' : 'Keyword added.' };
}

export async function addSafeDomainAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateSafeDomain({
    domain: formData.get('domain'),
    kind: formData.get('kind'),
    note: formData.get('note'),
  });
  if (!parsed.ok) return { ok: false, message: parsed.error };

  const db = monitoringDb();
  if (!db) return NO_DATABASE;

  try {
    const saved = await addSafeDomain(db, parsed.value);
    if (!saved.ok) return { ok: false, message: saved.error };
  } catch (error) {
    console.error('[monitoring] add safe domain failed', error);
    return FAILED;
  }

  revalidatePath('/monitoring', 'layout');
  return { ok: true, message: `${parsed.value.domain} added to the safe list.` };
}

export async function removeSafeDomainAction(formData: FormData): Promise<void> {
  const id = formData.get('id');
  const db = monitoringDb();
  if (!db || !isUuid(id)) return;

  try {
    await removeSafeDomain(db, id);
  } catch (error) {
    console.error('[monitoring] remove safe domain failed', error);
    return;
  }
  revalidatePath('/monitoring', 'layout');
}

export async function changeStatusAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateStatusChange({
    id: formData.get('id'),
    to: formData.get('to'),
    note: formData.get('note'),
  });
  if (!parsed.ok) return { ok: false, message: parsed.error };

  const db = monitoringDb();
  if (!db) return NO_DATABASE;

  try {
    const changed = await changeMentionStatus(db, parsed.value);
    if (!changed.ok) return { ok: false, message: changed.error };

    revalidatePath('/monitoring', 'layout');
    const promotion = changed.value.promotion;
    return { ok: true, message: promotion ? PROMOTION_MESSAGE[promotion] : 'Saved.' };
  } catch (error) {
    console.error('[monitoring] change status failed', error);
    return FAILED;
  }
}
