import { SectionHeading } from '@/components/primitives';
import { DatabaseMissing } from '@/components/monitoring/database-missing';
import { SafeDomainForm } from '@/components/monitoring/safe-domain-form';
import { BUTTON_QUIET, TD, TH } from '@/components/monitoring/styles';
import { removeSafeDomainAction } from '@/app/monitoring/actions';
import { listSafeDomains, monitoringDb } from '@/data/monitoring-store';
import { SAFE_KIND_LABEL } from '@/lib/monitoring/validate';

export const dynamic = 'force-dynamic';

export default async function SafeListPage() {
  const db = monitoringDb();
  if (!db) return <DatabaseMissing />;
  const domains = await listSafeDomains(db);

  return (
    <div className="space-y-10">
      <section aria-labelledby="safe-about-heading" className="max-w-2xl">
        <SectionHeading>
          <span id="safe-about-heading">What the safe list does</span>
        </SectionHeading>
        <p className="text-[14px] leading-relaxed">
          A mention on one of these sites, or on any subdomain of it, is always scored as low risk and
          is never sent to the AI. Add official JOOLA sites and resellers that JOOLA has authorised.
          Only add a reseller once it has been checked against the authorised distributor list.
        </p>
      </section>

      <section aria-labelledby="safe-add-heading" className="max-w-2xl">
        <SectionHeading>
          <span id="safe-add-heading">Add a site</span>
        </SectionHeading>
        <SafeDomainForm />
      </section>

      <section aria-labelledby="safe-heading">
        <SectionHeading count={domains.length}>
          <span id="safe-heading">Safe list</span>
        </SectionHeading>
        <div className="relative overflow-x-auto rounded border border-[var(--color-line)]">
          <table className="w-full border-collapse" style={{ minWidth: '720px' }}>
            <caption className="sr-only">Sites that are never scored as risky.</caption>
            <thead>
              <tr className="border-b border-[var(--color-line)] bg-[var(--color-surface)]">
                <th scope="col" className={TH}>Domain</th>
                <th scope="col" className={TH}>Type</th>
                <th scope="col" className={TH}>Note</th>
                <th scope="col" className={TH}>Remove</th>
              </tr>
            </thead>
            <tbody>
              {domains.map((d) => (
                <tr key={d.id} className="border-b border-[var(--color-line)] last:border-0">
                  <td className={`${TD} mono`}>{d.domain}</td>
                  <td className={TD}>{SAFE_KIND_LABEL[d.kind]}</td>
                  <td className={TD}>{d.note ?? '—'}</td>
                  <td className={TD}>
                    <form action={removeSafeDomainAction}>
                      <input type="hidden" name="id" value={d.id} />
                      <button type="submit" className={BUTTON_QUIET}>
                        Remove <span className="sr-only">{d.domain}</span>
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
