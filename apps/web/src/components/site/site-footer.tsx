import Link from 'next/link';
import { COMPANY_NAME, LEGAL_NAV } from '@/lib/site';

export function SiteFooter() {
  return (
    <footer className="mt-[clamp(80px,10vw,128px)] border-t border-border bg-card">
      <div className="mx-auto flex max-w-[1280px] flex-wrap justify-between gap-4 px-[clamp(16px,4vw,40px)] py-8 text-sm text-subtle">
        <span>
          © {new Date().getFullYear()} {COMPANY_NAME}
        </span>
        <nav aria-label="Pravno" className="flex flex-wrap gap-5">
          {LEGAL_NAV.map((item) => (
            <Link key={item.href} href={item.href} className="text-subtle hover:text-ink">
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
