import type { ReactNode } from 'react';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { SiteHeader } from '@/components/site/site-header';
import { Avatar, Logo } from '@/components/site/logo';
import { type SessionUser } from '@/server/session';
import { AreaNav, type AreaNavItem } from './area-nav';

const NAV: Record<'ADMIN' | 'TRUSTEE', AreaNavItem[]> = {
  ADMIN: [{ href: '/admin', label: 'Administracija', icon: 'building' }],
  TRUSTEE: [
    { href: '/upravitelj', label: 'Stečajni dolžniki', icon: 'building', exact: true },
    { href: '/upravitelj/drazbe', label: 'Vse dražbe', icon: 'list' },
    { href: '/upravitelj/identitete', label: 'Preverjanje identitete', icon: 'shield' },
    { href: '/upravitelj/placila', label: 'Uvoz izpiska', icon: 'file' },
  ],
};

const ROLE_LABEL: Record<SessionUser['role'], string> = {
  ADMIN: 'Administrator',
  TRUSTEE: 'Stečajni upravitelj',
  BIDDER: 'Dražitelj',
};

/** Trustee/admin portal: white left menu on desktop, top bar on small screens. */
export function AreaShell({
  user,
  badges = {},
  children,
}: {
  user: SessionUser;
  /** Counts shown next to menu items, by href. */
  badges?: Record<string, number>;
  children: ReactNode;
}) {
  if (user.role === 'BIDDER') return <BidderShell>{children}</BidderShell>;
  return (
    <div className="min-h-dvh num lg:flex">
      <aside className="flex flex-col gap-4 border-b border-border bg-card px-4 py-4 lg:sticky lg:top-0 lg:h-dvh lg:w-[248px] lg:shrink-0 lg:gap-7 lg:border-r lg:border-b-0 lg:py-[22px]">
        <div className="flex items-center justify-between gap-3 px-2 lg:block">
          <div>
            <Logo className="text-[22px]" />
            {user.role === 'TRUSTEE' && (
              <div className="mt-1 text-xs text-subtle">Portal upravitelja</div>
            )}
          </div>
          <div className="lg:hidden">
            <SignOutButton />
          </div>
        </div>
        <AreaNav items={NAV[user.role].map((i) => ({ ...i, badge: badges[i.href] ?? 0 }))} />
        <div className="mt-auto hidden items-center gap-2.5 p-2 lg:flex">
          <Avatar name={user.name} className="size-9 text-sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{user.name}</span>
            <span className="block text-xs text-subtle">{ROLE_LABEL[user.role]}</span>
          </span>
          <SignOutButton iconOnly />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-[clamp(16px,4vw,40px)] py-8">{children}</main>
    </div>
  );
}

/** Bidder area: the public header (signed-in variant) above the account content. */
function BidderShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh num">
      <SiteHeader />
      <main className="wrap pt-10 pb-24 [--wrap:1120px]">{children}</main>
    </div>
  );
}
