import type { DocumentContent } from '@domik/core';

/** A document built in core, as readable text (the same content that is rendered to PDF). */
export function DocumentText({ content }: { content: DocumentContent }) {
  return (
    <article className="grid gap-5 text-[15px] leading-relaxed text-ink-2">
      <header className="text-center">
        <h2 className="text-[15px] font-semibold text-ink uppercase">{content.title}</h2>
        {content.subtitle && <p className="mt-1 text-sm text-subtle">{content.subtitle}</p>}
      </header>
      {content.sections.map((s) => (
        <section key={s.heading} className="grid gap-2">
          <h3 className="font-semibold text-ink">{s.heading}</h3>
          {s.rows && (
            <dl className="grid gap-1 sm:grid-cols-[minmax(10rem,auto)_1fr] sm:gap-x-4">
              {s.rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-subtle">{label}</dt>
                  <dd className="mb-1 break-words sm:mb-0">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {s.paragraphs?.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {s.items && (
            <ol className="grid list-decimal gap-1.5 pl-6">
              {s.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          )}
        </section>
      ))}
    </article>
  );
}
