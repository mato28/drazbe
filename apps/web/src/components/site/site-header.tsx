import { PUBLIC_NAV } from '@/lib/site';
import { AccountNav } from './account-link';
import { Logo } from './logo';

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-divider bg-card">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-5 py-4 sm:px-[clamp(16px,4vw,40px)]">
        <Logo />
        <AccountNav nav={PUBLIC_NAV} />
      </div>
    </header>
  );
}
