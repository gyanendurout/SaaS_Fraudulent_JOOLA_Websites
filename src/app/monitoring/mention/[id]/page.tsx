import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Field, SectionHeading } from '@/components/primitives';
import { RiskBadge, StatusBadge } from '@/components/monitoring/badges';
import { DatabaseMissing } from '@/components/monitoring/database-missing';
import { StatusForm } from '@/components/monitoring/status-form';
import { BUTTON_QUIET, LINK } from '@/components/monitoring/styles';
import { getMention, listSafeDomains, monitoringDb } from '@/data/monitoring-store';
import { isoDay } from '@/lib/dates';
import { CATEGORY_LABEL } from '@/lib/monitoring/classify';
import { isUuid } from '@/lib/monitoring/filters';
import { planPromotion } from '@/lib/monitoring/promote';
import { STATUS_LABEL } from '@/lib/monitoring/status';

export const dynamic = 'force-dynamic';

function confirmHintFor(plan: ReturnType<typeof planPromotion>, domain: string, alreadyAdded: boolean): string {
  if (alreadyAdded) return `${domain} is already in Tracked domains.`;
  if (plan.action === 'add') {
    return `Choosing "Confirmed infringement" adds ${domain} to Tracked domains as a suspect site.`;
  }
  return plan.reason === 'platform'
    ? 'This page is on a marketplace or social platform. Confirming it records the decision here; the platform itself is not added to Tracked domains.'
    : 'This site is on the safe list. Confirming it records the decision here; it is not added to Tracked domains.';
}

export default async function MentionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const db = monitoringDb();
  if (!db) return <DatabaseMissing />;

  const [detail, safeList] = await Promise.all([getMention(db, id), listSafeDomains(db)]);
  if (!detail) notFound();
  const { mention, keywords, events } = detail;

  // Used only to describe what confirming would do; the date is not shown.
  const plan = planPromotion(mention, safeList, '');
  // Stored links are http(s) by construction; this is a second check before rendering one.
  const isSafeLink = /^https?:\/\//i.test(mention.url);

  return (
    // break-words is inherited: scraped titles, snippets and notes can hold one long unbroken string.
    <div className="space-y-10 break-words">
      <div>
        <Link href="/monitoring" className={BUTTON_QUIET}>
          Back to mentions
        </Link>
      </div>

      <header className="space-y-3">
        <h2 className="text-[20px] font-semibold leading-snug">{mention.title || mention.url}</h2>
        <div className="flex flex-wrap items-start gap-4">
          <RiskBadge mention={mention} />
          <StatusBadge status={mention.status} />
        </div>
        {isSafeLink && (
          <p className="break-all text-[13px]">
            <a
              href={mention.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`${LINK} mono inline-flex min-h-10 items-center`}
            >
              {mention.url}
            </a>{' '}
            <span className="text-[var(--color-ink-dim)]">(opens the live page in a new tab)</span>
          </p>
        )}
      </header>

      <section aria-labelledby="facts-heading">
        <SectionHeading>
          <span id="facts-heading">Details</span>
        </SectionHeading>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Domain">{mention.domain}</Field>
          <Field label="Found by us">{isoDay(mention.firstSeenAt)}</Field>
          <Field label="Published">{isoDay(mention.publishedAt)}</Field>
          <Field label="Category" mono={false}>
            {mention.category ? CATEGORY_LABEL[mention.category] : null}
          </Field>
          <Field label="Keywords" mono={false}>
            {keywords.length > 0 ? keywords.join(', ') : null}
          </Field>
          <Field label="Tracked domain" mono={false}>
            {mention.promotedDomainId ? (
              <Link href={`/domain/${mention.domain}`} className={`${LINK} inline-flex min-h-10 items-center`}>
                Open dossier
              </Link>
            ) : null}
          </Field>
        </dl>
      </section>

      <section aria-labelledby="reasons-heading">
        <SectionHeading>
          <span id="reasons-heading">Why the AI scored it this way</span>
        </SectionHeading>
        {mention.reasons.length > 0 ? (
          <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed">
            {mention.reasons.map((reason, index) => (
              <li key={`${index}-${reason}`}>{reason}</li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-[var(--color-ink-dim)]">
            Not scored yet. It will be retried on the next check.
          </p>
        )}
        <p className="mt-3 text-[12px] leading-relaxed text-[var(--color-ink-dim)]">
          The AI saw only the title and the snippet below, not the page itself.
        </p>
      </section>

      <section aria-labelledby="snippet-heading">
        <SectionHeading>
          <span id="snippet-heading">Snippet from Google</span>
        </SectionHeading>
        <blockquote className="border-l-2 border-[var(--color-line-bright)] pl-4 text-[14px] leading-relaxed">
          {mention.snippet || 'Google supplied no snippet.'}
        </blockquote>
      </section>

      <section aria-labelledby="review-heading" className="max-w-xl">
        <SectionHeading>
          <span id="review-heading">Review</span>
        </SectionHeading>
        {mention.reviewerNote && (
          <p className="mb-4 text-[13px] leading-relaxed">
            <span className="mono text-[11px] uppercase tracking-[0.14em]">Latest note</span>
            <span className="mt-1 block">{mention.reviewerNote}</span>
          </p>
        )}
        <StatusForm
          mentionId={mention.id}
          status={mention.status}
          confirmHint={confirmHintFor(plan, mention.domain, mention.promotedDomainId !== null)}
        />
      </section>

      {events.length > 0 && (
        <section aria-labelledby="history-heading">
          <SectionHeading count={events.length}>
            <span id="history-heading">History</span>
          </SectionHeading>
          <ol className="space-y-3 text-[13px]">
            {events.map((event) => (
              <li key={`${event.createdAt}-${event.toStatus}`} className="border-l border-[var(--color-line)] pl-4">
                <span className="mono text-[12px]">
                  {isoDay(event.createdAt)} {event.createdAt.slice(11, 16)} UTC
                </span>{' '}
                {event.fromStatus && event.fromStatus !== event.toStatus
                  ? `${STATUS_LABEL[event.fromStatus]} → ${STATUS_LABEL[event.toStatus]}`
                  : 'Note added'}
                {event.note && <span className="mt-1 block text-[var(--color-ink-dim)]">{event.note}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
