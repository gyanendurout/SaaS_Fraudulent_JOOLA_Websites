import { SectionHeading } from '@/components/primitives';
import { DatabaseMissing } from '@/components/monitoring/database-missing';
import { KeywordForm } from '@/components/monitoring/keyword-form';
import { TD, TH } from '@/components/monitoring/styles';
import { listKeywords, monitoringDb } from '@/data/monitoring-store';
import { isoDay } from '@/lib/dates';
import type { Keyword } from '@/lib/monitoring/types';
import { KEYWORD_KIND_LABEL } from '@/lib/monitoring/validate';

export const dynamic = 'force-dynamic';

function feedStatus(k: Keyword): { text: string; isProblem: boolean } {
  if (!k.rssUrl) return { text: 'No feed link yet', isProblem: true };
  if (k.lastFetchOk === null) return { text: 'Not checked yet', isProblem: false };
  if (k.lastFetchOk) return { text: `Working · last read ${isoDay(k.lastFetchedAt)}`, isProblem: false };
  return { text: `Failed · ${k.lastFetchError ?? 'unknown error'}`, isProblem: true };
}

export default async function KeywordsPage() {
  const db = monitoringDb();
  if (!db) return <DatabaseMissing />;
  const keywords = await listKeywords(db);

  return (
    <div className="space-y-10">
      <section aria-labelledby="howto-heading" className="max-w-2xl">
        <SectionHeading>
          <span id="howto-heading">How to get a feed link</span>
        </SectionHeading>
        <ol className="list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed">
          <li>
            Sign in to a Google account and open <span className="mono">google.com/alerts</span>. A free
            account is enough.
          </li>
          <li>Type the keyword. Use quotes for an exact phrase.</li>
          <li>
            Choose <strong>Show options</strong>, then set <strong>How often</strong> to As-it-happens,{' '}
            <strong>How many</strong> to All results, and <strong>Deliver to</strong> to RSS feed.
          </li>
          <li>Create the alert, then copy the address behind its RSS icon.</li>
          <li>Paste that address into the keyword below.</li>
        </ol>
      </section>

      <section aria-labelledby="add-heading" className="max-w-2xl">
        <SectionHeading>
          <span id="add-heading">Add a keyword</span>
        </SectionHeading>
        <KeywordForm />
      </section>

      <section aria-labelledby="keywords-heading">
        <SectionHeading count={keywords.length}>
          <span id="keywords-heading">Keywords</span>
        </SectionHeading>
        <div className="relative overflow-x-auto rounded border border-[var(--color-line)]">
          <table className="w-full border-collapse" style={{ minWidth: '860px' }}>
            <caption className="sr-only">Monitored keywords and the state of each Google Alerts feed.</caption>
            <thead>
              <tr className="border-b border-[var(--color-line)] bg-[var(--color-surface)]">
                <th scope="col" className={TH}>Keyword</th>
                <th scope="col" className={TH}>Type</th>
                <th scope="col" className={TH}>Monitoring</th>
                <th scope="col" className={TH}>Feed</th>
                <th scope="col" className={TH}>Change</th>
              </tr>
            </thead>
            <tbody>
              {keywords.map((k) => {
                const feed = feedStatus(k);
                return (
                  <tr key={k.id} className="border-b border-[var(--color-line)] last:border-0">
                    <td className={`${TD} mono`}>{k.term}</td>
                    <td className={TD}>{KEYWORD_KIND_LABEL[k.kind]}</td>
                    <td className={TD}>{k.isActive ? 'On' : 'Off'}</td>
                    <td className={`${TD} ${feed.isProblem ? 'text-[var(--color-warn)]' : ''}`}>{feed.text}</td>
                    <td className={TD}>
                      <details>
                        <summary className="inline-flex min-h-10 cursor-pointer items-center rounded px-2 text-[13px] hover:bg-[var(--color-raised)]">
                          Edit <span className="sr-only">{k.term}</span>
                        </summary>
                        <div className="mt-3 w-[min(520px,80vw)]">
                          <KeywordForm keyword={k} />
                        </div>
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
