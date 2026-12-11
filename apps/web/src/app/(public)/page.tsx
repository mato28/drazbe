import { publicService } from '@domik/core';
import { LOT_CATEGORY_LABEL, LOT_TYPE_SLUG, LOT_TYPES } from '@domik/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AuctionCard } from '@/components/public/auction-card';
import { HeroAuctionRoom } from '@/components/public/hero-auction-room';
import { Button } from '@/components/ui/button';
import { DEMO_REQUEST_HREF, SITE_DESCRIPTION, SITE_TAGLINE } from '@/lib/site';
import { cn } from '@/lib/utils';
import { serviceContext } from '@/server/services';

export const metadata: Metadata = {
  title: { absolute: `Slobid — ${SITE_TAGLINE}` },
  description: SITE_DESCRIPTION,
  alternates: { canonical: '/' },
};

const STEPS = [
  { title: 'Odprite račun', text: 'Potrdite identiteto enkrat, nato dražite na vseh dražbah.' },
  { title: 'Plačajte varščino', text: 'Neposredno na stečajni račun. Če ne zmagate, se vrne.' },
  {
    title: 'Dražite v živo',
    text: 'Ponudbe v realnem času. Pozna ponudba podaljša dražbo za 2 minuti.',
  },
  {
    title: 'Plačilo in prevzem',
    text: 'Po potrditvi sodišča plačate kupnino in prevzamete predmet.',
  },
] as const;

// LEGAL-REVIEW: FAQ copy comes from the design; have the lawyer confirm it before launch.
const FAQ = [
  {
    q: 'Ali je nakup na spletni dražbi pravno veljaven?',
    a: 'Da. Vsako prodajo predhodno odobri sodišče, ki vodi stečajni postopek.',
  },
  {
    q: 'Kaj se zgodi z varščino, če ne zmagam?',
    a: 'Upravitelj vam jo vrne po zaključku dražbe.',
  },
  { q: 'Ali si lahko predmet ogledam?', a: 'Da, ogled se dogovori z upraviteljem.' },
  {
    q: 'Kaj je predkupna pravica?',
    a: 'Nekateri upravičenci lahko po dražbi kupijo predmet po najvišji ponujeni ceni. Pri dražbi je to vedno označeno.',
  },
] as const;

const sectionGap = 'mt-[clamp(80px,10vw,128px)]';

export default async function HomePage() {
  // The design shows the next four auctions per category; empty categories are left out.
  const ctx = serviceContext();
  const rows = (
    await Promise.all(
      LOT_TYPES.map(async (t) => ({
        type: t,
        items: (await publicService.listPublicAuctions(ctx, { stran: 1, kategorija: t }, 4)).items,
      })),
    )
  ).filter((r) => r.items.length > 0);
  const now = new Date();

  return (
    <>
      <section className="overflow-hidden border-b border-divider bg-card">
        <div className="wrap grid items-center gap-x-10 gap-y-6 pt-[clamp(32px,5vw,56px)] pb-[clamp(40px,5vw,64px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,660px)]">
          <div className="min-w-0">
            <h1 className="text-[clamp(40px,5vw,66px)] leading-[1.03] font-bold tracking-[-2.5px]">
              Dražbena dvorana, odprta v vsakem domu.
            </h1>
            <p className="mt-6 max-w-[500px] text-[clamp(17px,1.8vw,19px)] leading-[1.55] text-body">
              Premoženje iz stečajev na javnih dražbah. Dražitelji so med seboj anonimni, vsi vidijo
              iste ponudbe v istem trenutku.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg" className="rounded-xl px-[26px] text-base">
                <Link href="/drazbe">Razišči dražbe</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="rounded-xl px-6 text-base font-medium"
              >
                <a href="#kako">Kako deluje</a>
              </Button>
            </div>
            <ul className="mt-11 flex flex-wrap gap-x-7 gap-y-3 text-sm text-body">
              <li>Prodaje odobri sodišče</li>
              <li>Varščina gre na račun dolžnika</li>
              <li>Vsaka ponudba s časovnim žigom</li>
            </ul>
          </div>
          <div className="mx-auto w-full max-w-[660px]">
            <HeroAuctionRoom />
          </div>
        </div>
      </section>

      <main className="wrap pb-[clamp(80px,10vw,128px)]">
        {rows.map((row) => (
          <section key={row.type} className="mt-[clamp(56px,7vw,88px)]">
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 className="text-[clamp(24px,3vw,32px)] font-bold tracking-[-0.8px]">
                {LOT_CATEGORY_LABEL[row.type]}
              </h2>
              <Link
                href={`/drazbe?kategorija=${LOT_TYPE_SLUG[row.type]}`}
                className="rounded-md border border-border bg-card px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap hover:border-input"
              >
                Poglej vse →
              </Link>
            </div>
            <ul className="flex snap-x snap-mandatory [scrollbar-width:none] gap-4 overflow-x-auto p-0.5">
              {row.items.map((a) => (
                <li key={a.id} className="min-w-[264px] flex-[0_0_calc((100%-48px)/4)] snap-start">
                  <AuctionCard auction={a} now={now} />
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section id="kako" className={cn(sectionGap, 'scroll-mt-24')}>
          <p className="text-sm font-semibold text-link">Kako deluje</p>
          <h2 className="mt-2.5 max-w-[680px] text-[clamp(32px,4.6vw,52px)] leading-[1.1] font-bold tracking-[-1.6px]">
            Od registracije do ključev v štirih korakih.
          </h2>
          <ol className="mt-10 grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-4">
            {STEPS.map((s, i) => {
              const last = i === STEPS.length - 1;
              return (
                <li
                  key={s.title}
                  className={cn(
                    'rounded-3xl p-6',
                    last ? 'bg-ink text-white' : 'border border-border bg-card',
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex size-9 items-center justify-center rounded-md font-bold',
                      last ? 'bg-brand text-white' : 'bg-brand-tint text-link',
                    )}
                  >
                    {i + 1}
                  </span>
                  <h3 className="mt-7 mb-2 text-[19px] font-bold">{s.title}</h3>
                  <p
                    className={cn(
                      'text-[15px] leading-[1.55]',
                      last ? 'text-[#A3ABBD]' : 'text-ink-2',
                    )}
                  >
                    {s.text}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>

        <section
          id="upravitelji"
          className={cn(
            sectionGap,
            'scroll-mt-24 rounded-[28px] bg-ink p-[clamp(28px,5vw,56px)] text-white',
          )}
        >
          <p className="text-sm font-semibold text-[#8C96FF]">Za stečajne upravitelje</p>
          <h2 className="mt-2.5 text-[clamp(30px,4vw,44px)] leading-[1.1] font-bold tracking-[-1.2px]">
            Vsa dražba na enem zaslonu.
          </h2>
          <p className="mt-4 max-w-[480px] text-[17px] leading-[1.55] text-[#A3ABBD]">
            Varščine, ponudbe in zapisnik za sodišče na enem mestu.
          </p>
          {DEMO_REQUEST_HREF && (
            <a
              href={DEMO_REQUEST_HREF}
              className="mt-7 inline-block rounded-xl bg-white px-6 py-[15px] text-base font-semibold text-ink hover:bg-white/90"
            >
              Dogovorite se za predstavitev
            </a>
          )}
        </section>

        <section className={cn(sectionGap, 'flex flex-wrap gap-10')}>
          <h2 className="flex-[1_1_300px] text-[clamp(32px,4.6vw,48px)] leading-[1.1] font-bold tracking-[-1.4px]">
            Pogosta vprašanja
          </h2>
          <div className="flex flex-[2_1_520px] flex-col gap-2.5">
            {FAQ.map((f) => (
              <details
                key={f.q}
                className="group rounded-2xl border border-border bg-card px-[22px] py-5"
              >
                <summary className="flex cursor-pointer list-none justify-between gap-4 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-link transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-2.5 text-[15px] leading-[1.6] text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
