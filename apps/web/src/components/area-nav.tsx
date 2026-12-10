'use client';

import { Building2, FileText, List, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const ICONS = { building: Building2, list: List, file: FileText, shield: ShieldCheck } as const;

export interface AreaNavItem {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  /** Active only on this exact path (not on deeper paths that have their own item). */
  exact?: boolean;
  /** Small count after the label (e.g. identities waiting for review). */
  badge?: number;
}

export function AreaNav({ items }: { items: AreaNavItem[] }) {
  const pathname = usePathname();
  const active = (item: AreaNavItem) =>
    item.exact
      ? pathname === item.href ||
        (pathname.startsWith(`${item.href}/`) &&
          !items.some((o) => o !== item && pathname.startsWith(o.href)))
      : pathname === item.href || pathname.startsWith(`${item.href}/`);

  return (
    <nav
      aria-label="Navigacija"
      className="flex gap-0.5 overflow-x-auto lg:flex-col [&::-webkit-scrollbar]:hidden"
    >
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const on = active(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={on ? 'page' : undefined}
            className={cn(
              'flex shrink-0 items-center gap-3 rounded-md px-3 py-[11px] text-[15px] font-medium whitespace-nowrap text-ink-2 hover:bg-hover hover:text-ink',
              on && 'bg-hover font-semibold text-ink',
            )}
          >
            <Icon className="size-[18px] shrink-0" strokeWidth={1.8} aria-hidden />
            {item.label}
            {item.badge ? (
              <span className="ml-auto rounded-full bg-warning-bg px-2 py-0.5 text-xs font-semibold text-[#B45309]">
                {item.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
