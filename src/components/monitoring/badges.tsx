import { RiskMeter } from '@/components/primitives';
import type { RiskLevel } from '@/lib/monitoring/classify';
import { STATUS_LABEL, type MentionStatus } from '@/lib/monitoring/status';
import type { Mention } from '@/lib/monitoring/types';

const PILL = 'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-medium whitespace-nowrap';

const RISK_STYLE: Record<RiskLevel, { label: string; tone: string; dot: string }> = {
  high: {
    label: 'High',
    tone: 'bg-[var(--color-critical-dim)] text-[var(--color-critical)]',
    dot: 'bg-[var(--color-critical)]',
  },
  medium: {
    label: 'Medium',
    tone: 'bg-[var(--color-warn-dim)] text-[var(--color-warn)]',
    dot: 'bg-[var(--color-warn)]',
  },
  low: {
    label: 'Low',
    tone: 'bg-[var(--color-raised)] text-[var(--color-ink-dim)]',
    dot: 'bg-[var(--color-ink-faint)]',
  },
};

/** Level as text plus the score. Colour is never the only signal. */
export function RiskBadge({ mention }: { mention: Pick<Mention, 'riskLevel' | 'riskScore'> }) {
  if (mention.riskLevel === null || mention.riskScore === null) {
    return <span className={`${PILL} bg-[var(--color-raised)] text-[var(--color-ink-dim)]`}>Unclassified</span>;
  }
  const style = RISK_STYLE[mention.riskLevel];
  return (
    <div className="flex flex-col gap-1.5">
      <span className={`${PILL} ${style.tone} self-start`}>
        <span aria-hidden className={`size-1.5 rounded-full ${style.dot}`} />
        {style.label}
      </span>
      <RiskMeter score={mention.riskScore} />
    </div>
  );
}

const STATUS_TONE: Record<MentionStatus, string> = {
  new: 'bg-[var(--color-info-dim)] text-[var(--color-info)]',
  in_review: 'bg-[var(--color-warn-dim)] text-[var(--color-warn)]',
  confirmed_infringement: 'bg-[var(--color-critical-dim)] text-[var(--color-critical)]',
  false_positive: 'bg-[var(--color-safe-dim)] text-[var(--color-safe)]',
  ignored: 'bg-[var(--color-raised)] text-[var(--color-ink-dim)]',
  resolved: 'bg-[var(--color-raised)] text-[var(--color-ink-dim)]',
};

export function StatusBadge({ status }: { status: MentionStatus }) {
  return <span className={`${PILL} ${STATUS_TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}
