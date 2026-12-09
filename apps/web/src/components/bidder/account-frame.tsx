'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { cn } from '@/lib/utils';

const ITEMS = [
  { href: '/drazitelj', label: 'Moje dražbe' },
  { href: '/drazitelj/profil', label: 'Profil' },
] as const;

const item =
  'rounded-md border border-transparent px-3.5 py-[11px] text-left text-[15px] font-medium whitespace-nowrap';

/** "Moj račun": title, account menu (Moje dražbe / Profil / Odjava) and the page content. */
export function AccountFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <>
      <h1 className="text-[clamp(30px,4vw,40px)] font-bold tracking-[-1.2px]">Moj račun</h1>
      <div className="mt-6 flex flex-col gap-7 md:flex-row md:items-start">
        <nav
          aria-label="Moj račun"
          className="flex flex-wrap gap-1 md:w-[220px] md:shrink-0 md:flex-col"
        >
          {ITEMS.map((i) => {
            const active = pathname === i.href;
            return (
              <Link
                key={i.href}
                href={i.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  item,
                  active
                    ? 'border-border bg-card font-semibold text-ink'
                    : 'text-ink-2 hover:text-ink',
                )}
              >
                {i.label}
              </Link>
            );
          })}
          <SignOutButton className={cn(item, 'cursor-pointer text-subtle hover:text-ink')} />
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-4">{children}</div>
      </div>
    </>
  );
}
