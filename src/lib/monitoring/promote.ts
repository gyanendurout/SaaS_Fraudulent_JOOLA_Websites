/**
 * What "Confirmed infringement" writes to the existing tracked-domain list.
 *
 * The row is a SUSPECT, never confirmed_fraud. In this codebase confirmed_fraud
 * makes the takedown pack state that a distributor's test purchase was paid for
 * and never delivered. A reviewer reading a web page has not established that.
 *
 * Every value used here already passes the existing check constraints on
 * bp_domains, so no existing table, type or page has to change.
 */

import { matchBrandDomain } from '@/lib/domain-match';
import { isPlatformHost, matchSafeDomain, type SafeDomain } from './safe-list';

export interface PromotedDomainRow {
  domain: string;
  hostname: string;
  match_kind: string;
  classification: 'suspect';
  discovery_source: 'web_search';
  /** The reviewer has just seen the page. The daily sweep re-checks it. */
  is_live: true;
  notes: string;
}

export type PromotionPlan =
  | { action: 'add'; row: PromotedDomainRow }
  | { action: 'skip'; reason: 'platform' | 'safe_listed' };

export function planPromotion(
  mention: { url: string; domain: string; hostname: string },
  safeList: readonly SafeDomain[],
  today: string
): PromotionPlan {
  if (matchSafeDomain(mention.hostname, safeList)) return { action: 'skip', reason: 'safe_listed' };
  if (isPlatformHost(mention.hostname)) return { action: 'skip', reason: 'platform' };

  return {
    action: 'add',
    row: {
      domain: mention.domain,
      hostname: mention.hostname,
      // Graded on the registrable domain only, the same rule the sweep uses.
      match_kind: matchBrandDomain(mention.domain)?.matchKind ?? 'manual',
      classification: 'suspect',
      discovery_source: 'web_search',
      is_live: true,
      notes:
        // States what happened, not a conclusion: a status click is not evidence.
        `Marked "Confirmed infringement" by a reviewer in Brand monitoring on ${today}. ` +
        `This is a reviewer's judgement of a web page, not a verified test purchase. ` +
        `Found by Google Alerts, not by the DNS sweep. Mention: ${mention.url}`,
    },
  };
}
