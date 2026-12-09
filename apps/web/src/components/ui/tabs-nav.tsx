import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Underlined page tabs as links (design: 15 px, active bold with a 2 px ink rule). */
export function TabsNav({
  tabs,
  current,
  className,
}: {
  tabs: { key: string; href: string; label: ReactNode }[];
  current: string;
  className?: string;
}) {
  return (
    <nav
      aria-label="Zavihki"
      className={cn(
        'flex gap-6 overflow-x-auto border-b border-border [&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      {tabs.map((t) => {
        const on = t.key === current;
        return (
          <Link
            key={t.key}
            href={t.href}
            scroll={false}
            aria-current={on ? 'page' : undefined}
            className={cn(
              '-mb-px shrink-0 border-b-2 border-transparent py-3 text-[15px] font-medium whitespace-nowrap text-ink-2 hover:text-ink',
              on && 'border-ink font-bold text-ink',
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
