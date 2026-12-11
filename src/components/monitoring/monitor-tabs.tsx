'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/monitoring', label: 'Mentions' },
  { href: '/monitoring/keywords', label: 'Keywords' },
  { href: '/monitoring/safe-list', label: 'Safe list' },
];

/** Client-only because the active tab depends on the current path. */
export function MonitorTabs() {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === '/monitoring'
      ? pathname === '/monitoring' || pathname.startsWith('/monitoring/mention')
      : pathname.startsWith(href);

  return (
    <nav aria-label="Brand monitoring" className="flex flex-wrap gap-1 border-b border-[var(--color-line)] pb-2 text-[13px]">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={isActive(tab.href) ? 'page' : undefined}
          className={`inline-flex min-h-10 cursor-pointer items-center rounded px-3 transition-colors duration-150 hover:bg-[var(--color-raised)] ${
            isActive(tab.href) ? 'bg-[var(--color-raised)] font-medium' : ''
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
