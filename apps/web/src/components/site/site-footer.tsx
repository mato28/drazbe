import Link from 'next/link';
import { COMPANY_NAME, CONTACT_EMAIL, LEGAL_NAV } from '@/lib/site';

export function SiteFooter() {
  return (
    <footer className="mt-[clamp(80px,10vw,128px)] border-t border-border bg-card">
      <div className="wrap flex flex-wrap justify-between gap-4 py-8 text-sm text-subtle">
        <span className="flex flex-wrap gap-x-5 gap-y-1">
          <span>
            © {new Date().getFullYear()} {COMPANY_NAME}
          </span>
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-subtle hover:text-ink">
            {CONTACT_EMAIL}
          </a>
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
