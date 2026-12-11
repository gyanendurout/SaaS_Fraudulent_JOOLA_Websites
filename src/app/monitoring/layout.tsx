import { MonitorTabs } from '@/components/monitoring/monitor-tabs';

export const metadata = { title: 'Brand monitoring — JOOLA Brand Protection' };

export default function MonitoringLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-[24px] font-semibold leading-tight sm:text-[30px]">Brand monitoring</h1>
        <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-[var(--color-ink-dim)]">
          New web mentions of JOOLA found by Google Alerts, each scored by AI for review. The score is a
          starting point for a person, not a finding. Google Alerts sees only part of the web, so an
          empty list does not mean there is nothing to find.
        </p>
      </header>
      <MonitorTabs />
      {children}
    </div>
  );
}
