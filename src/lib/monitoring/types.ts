import type { Category, RiskLevel } from './classify';
import type { SafeKind } from './safe-list';
import type { MentionStatus } from './status';
import type { KeywordKind } from './validate';

export type AiStatus = 'pending' | 'classified' | 'failed';

export interface Mention {
  id: string;
  url: string;
  domain: string;
  hostname: string;
  title: string;
  snippet: string;
  /** From the feed. Null when the feed gave none. */
  publishedAt: string | null;
  /** When this app first saw it. */
  firstSeenAt: string;
  aiStatus: AiStatus;
  category: Category | null;
  riskScore: number | null;
  riskLevel: RiskLevel | null;
  reasons: string[];
  safeListed: boolean;
  status: MentionStatus;
  reviewerNote: string | null;
  promotedDomainId: string | null;
}

export interface Keyword {
  id: string;
  term: string;
  kind: KeywordKind;
  rssUrl: string | null;
  isActive: boolean;
  lastFetchedAt: string | null;
  lastFetchOk: boolean | null;
  lastFetchError: string | null;
}

export interface SafeDomainRow {
  id: string;
  domain: string;
  kind: SafeKind;
  note: string | null;
}

export interface MentionEvent {
  fromStatus: MentionStatus | null;
  toStatus: MentionStatus;
  note: string | null;
  createdAt: string;
}

export interface MonitorRun {
  trigger: 'visit' | 'schedule';
  status: 'running' | 'done' | 'partial' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  mentionsNew: number;
  feedsFailed: number;
}

export interface RiskCounts {
  high: number;
  medium: number;
  low: number;
  unclassified: number;
}

/** What a server action reports back to its form. */
export interface FormState {
  ok: boolean;
  message: string;
}
