import type { ReactNode } from 'react';

/** Text pages (Kako deluje, legal pages) in the "Splošni pogoji" template. */
export function ProsePage({
  title,
  lead,
  toc,
  children,
}: {
  title: string;
  lead?: string;
  /** Section menu on the left; ids must match the sections' ids. */
  toc?: { id: string; title: string }[];
  children: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-[1080px] px-[clamp(16px,4vw,40px)] pt-12 pb-24">
      <h1 className="text-[clamp(32px,4.5vw,44px)] leading-tight font-bold tracking-[-1.3px] text-balance">
        {title}
      </h1>
      {lead && <p className="mt-2 text-[15px] text-subtle">{lead}</p>}
      <div className="mt-8 flex flex-wrap items-start gap-10">
        {toc && (
          <nav
            aria-label="Poglavja"
            className="sticky top-6 flex max-w-[240px] flex-[1_1_220px] flex-col gap-0.5 max-md:hidden"
          >
            {toc.map((t) => (
              <a
                key={t.id}
                href={`#${t.id}`}
                className="rounded-sm px-3 py-2 text-sm font-medium text-ink-2 hover:bg-card hover:text-ink"
              >
                {t.title}
              </a>
            ))}
          </nav>
        )}
        <article className="grid min-w-0 flex-[999_1_520px] gap-3 rounded-3xl border border-border bg-card px-[clamp(20px,4vw,36px)] pt-2 pb-10 text-base leading-[1.7] text-ink-2 [&_a:not([data-slot])]:font-medium [&_a:not([data-slot])]:text-link [&_a:not([data-slot]):hover]:underline [&_h2]:mt-9 [&_h2]:scroll-mt-6 [&_h2]:text-[22px] [&_h2]:leading-tight [&_h2]:font-bold [&_h2]:tracking-[-0.4px] [&_h2]:text-ink [&_li]:ml-5 [&_ol]:grid [&_ol]:list-decimal [&_ol]:gap-2 [&_strong]:text-ink [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-2 [&>*:first-child]:mt-8">
          {children}
        </article>
      </div>
    </main>
  );
}
