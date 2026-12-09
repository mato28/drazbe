'use client';

import { usePathname } from 'next/navigation';
import { HOME_NAV, PUBLIC_NAV } from '@/lib/site';
import { cn } from '@/lib/utils';
import { AccountNav } from './account-link';
import { Logo } from './logo';

export function SiteHeader() {
  // On the home page the header and the white hero read as one block (no divider between them).
  const home = usePathname() === '/';
  return (
    <header
      className={cn(
        'sticky top-0 z-20 border-b bg-card',
        home ? 'border-transparent' : 'border-divider',
      )}
    >
      <div className="wrap flex items-center justify-between gap-4 py-4 max-sm:px-5">
        <Logo />
        <AccountNav nav={home ? HOME_NAV : PUBLIC_NAV} />
      </div>
    </header>
  );
}
