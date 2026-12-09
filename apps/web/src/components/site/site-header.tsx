import { PUBLIC_NAV } from '@/lib/site';
import { AccountNav } from './account-link';
import { Logo } from './logo';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-divider bg-card">
      <div className="wrap flex items-center justify-between gap-4 py-4 max-sm:px-5">
        <Logo />
        <AccountNav nav={PUBLIC_NAV} />
      </div>
    </header>
  );
}
