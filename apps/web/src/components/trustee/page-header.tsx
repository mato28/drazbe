import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

export function PageHeader({
  title,
  subtitle,
  back,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 grid gap-3">
      {back && (
        <Link
          href={back.href}
          className="flex w-fit items-center gap-1 text-sm font-medium text-subtle hover:text-ink"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[clamp(28px,4vw,32px)] leading-tight font-bold tracking-[-1px]">
            {title}
          </h1>
          {subtitle && <p className="mt-1 text-subtle">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function Section({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-10 grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold tracking-[-0.4px]">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** Numbered white card from the "Nova dražba" design (1 Predmet prodaje, 2 Fotografije, …). */
export function FormCard({
  n,
  title,
  actions,
  id,
  children,
}: {
  /** Step number chip; omitted for a single card. */
  n?: number;
  title: string;
  actions?: ReactNode;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="rounded-3xl border border-border bg-card p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-3">
        {n !== undefined && (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-hover text-sm font-bold">
            {n}
          </span>
        )}
        <h2 className="flex-1 text-[19px] font-bold tracking-[-0.3px]">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
