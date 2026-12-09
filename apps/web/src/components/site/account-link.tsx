'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { authClient } from '@/lib/auth-client';
import { cn } from '@/lib/utils';
import { Avatar } from './logo';

interface NavItem {
  readonly href: string;
  readonly label: string;
}

const linkClass = 'rounded-md px-3 py-2.5 text-[15px] font-medium text-ink-2 hover:text-ink';
const activeClass = 'font-semibold text-ink';
const ctaClass =
  'rounded-md bg-ink px-[18px] py-[11px] text-[15px] font-semibold text-white hover:bg-ink/90';

/**
 * Public header navigation. Signed in: "Dražbe" + "Moj račun" pill (also on phones).
 * Visitors: links + "Prijava" + "Odpri račun"; on phones these sit behind a menu button.
 */
export function AccountNav({ nav }: { nav: readonly NavItem[] }) {
  const { data, isPending } = authClient.useSession();
  const pathname = usePathname();
  // The menu stays open only on the page where it was opened, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  if (data) {
    return (
      <nav aria-label="Glavna navigacija" className="flex items-center gap-1.5">
        <Link href="/drazbe" className={cn(linkClass, isActive('/drazbe') && activeClass)}>
          Dražbe
        </Link>
        <Link
          href="/nadzorna-plosca"
          className="flex items-center gap-2 rounded-full border border-border py-1.5 pr-3 pl-1.5 text-[15px] font-semibold text-ink hover:bg-hover"
        >
          <Avatar name={data.user.name} />
          Moj račun
        </Link>
      </nav>
    );
  }

  const links = (
    <>
      {nav.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={cn(linkClass, isActive(item.href) && activeClass)}
        >
          {item.label}
        </Link>
      ))}
      <Link
        href="/prijava"
        className={cn(linkClass, 'text-ink', isActive('/prijava') && activeClass)}
      >
        Prijava
      </Link>
      <Link href="/registracija" className={cn(ctaClass, 'text-center')}>
        Odpri račun
      </Link>
    </>
  );

  return (
    <>
      <nav
        aria-label="Glavna navigacija"
        className={cn('hidden items-center gap-1.5 md:flex', isPending && 'invisible')}
      >
        {links}
      </nav>
      <button
        type="button"
        aria-label="Meni"
        aria-expanded={open}
        onClick={() => {
          setOpenOn(open ? null : pathname);
        }}
        className="flex size-10 items-center justify-center rounded-md bg-page text-ink md:hidden"
      >
        {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
      </button>
      {open && (
        // In-page links (#kako) keep the pathname, so a tap on any link closes the menu explicitly.
        <nav
          aria-label="Glavna navigacija"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a')) setOpenOn(null);
          }}
          className="absolute inset-x-0 top-full flex flex-col gap-1 border-b border-divider bg-card px-5 pt-2 pb-5 md:hidden"
        >
          {links}
        </nav>
      )}
    </>
  );
}
