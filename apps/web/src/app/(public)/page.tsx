import { publicService } from '@domik/core';
import { LOT_CATEGORY_LABEL, LOT_TYPE_SLUG, LOT_TYPES } from '@domik/shared';
import type { Metadata } from 'next';
import { ArrowRight, Download, FileCheck2, History, ListChecks } from 'lucide-react';
import Link from 'next/link';
import { AuctionCard } from '@/components/public/auction-card';
import { HeroAuctionRoom } from '@/components/public/hero-auction-room';
import { HomeFaq } from '@/components/public/home-faq';
import { HomeSteps } from '@/components/public/home-steps';
import { Button } from '@/components/ui/button';
import { DEMO_REQUEST_HREF, SITE_DESCRIPTION, SITE_TAGLINE } from '@/lib/site';
import { serviceContext } from '@/server/services';

export const metadata: Metadata = {
  title: { absolute: `${SITE_TAGLINE} | Slobid` },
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

// Documents the platform produces for the trustee (the "Za upravitelje" band).
const TRUSTEE_DOCUMENTS = [
  { label: 'Seznam dražiteljev z varščino', Icon: ListChecks },
  { label: 'Potek ponudb s časovnimi žigi', Icon: History },
  { label: 'Zapisnik o javni dražbi za sodišče', Icon: FileCheck2 },
] as const;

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
            <h1 className="text-[clamp(40px,5vw,66px)] leading-[1.03] font-bold tracking-[-0.02em]">
              Spletne dražbe stečajnega premoženja.
            </h1>
            <p className="mt-6 max-w-[500px] text-[clamp(17px,1.8vw,19px)] leading-[1.55] text-body">
              Nepremičnine, vozila, stroji in zaloge iz stečajev. Dražite od doma, pod enakimi
              pogoji kot vsi drugi.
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
          </div>
          <div className="mx-auto w-full max-w-[660px]">
            <HeroAuctionRoom />
          </div>
        </div>
      </section>

      <main>
        <div className="wrap flex flex-col gap-6 pt-[clamp(56px,7vw,96px)] pb-[clamp(80px,10vw,128px)]">
          {rows.map((row) => (
            <section key={row.type}>
              <div className="mb-5 flex items-center justify-between gap-4">
                <h2 className="text-[clamp(24px,3vw,30px)] leading-[1.27] font-bold tracking-[-0.01em]">
                  {LOT_CATEGORY_LABEL[row.type]}
                </h2>
                <Link
                  href={`/drazbe?kategorija=${LOT_TYPE_SLUG[row.type]}`}
                  className="flex items-center gap-1.5 rounded-[10px] border border-mist-400 bg-white px-3.5 py-2 text-sm leading-5 font-semibold whitespace-nowrap text-navy hover:bg-hover"
                >
                  Poglej vse
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              </div>
              <ul className="flex snap-x snap-mandatory [scrollbar-width:none] gap-4 overflow-x-auto p-0.5">
                {row.items.map((a) => (
                  <li
                    key={a.id}
                    className="min-w-[264px] flex-[0_0_calc((100%-48px)/4)] snap-start"
                  >
                    <AuctionCard auction={a} now={now} stillLiveIcon />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <section id="kako" className="scroll-mt-24 bg-navy py-[clamp(80px,10vw,128px)]">
          <div className="wrap">
            <h2 className="max-w-[680px] text-[clamp(32px,4.6vw,48px)] leading-[1.25] font-bold tracking-[-0.02em] text-white">
              Od registracije do ključev v štirih korakih.
            </h2>
            <div className="mt-10">
              <HomeSteps steps={STEPS} />
            </div>
          </div>
        </section>

        <section id="upravitelji" className="wrap scroll-mt-24 py-[clamp(80px,10vw,128px)]">
          <div className="flex flex-wrap items-center gap-x-16 gap-y-10 rounded-[28px] border border-mist-300 bg-white p-[clamp(24px,4.5vw,56px)] shadow-2xl">
            <div className="flex min-w-[min(100%,320px)] flex-[1_1_0] flex-col gap-8">
              <div className="flex flex-col gap-4">
                <h2 className="text-[clamp(28px,3.4vw,36px)] leading-[1.22] font-bold tracking-[-0.02em]">
                  Dražba, ki sama pripravi zapisnik.
                </h2>
                <p className="max-w-[520px] text-lg leading-[26px] text-navy-600">
                  Slobid prevzame preverjanje varščin in potek dražbe. Ob zaključku prejmete
                  zapisnik, pripravljen za sodišče.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                {DEMO_REQUEST_HREF && (
                  <Button asChild size="lg" className="rounded-xl px-6 text-base">
                    <Link href={DEMO_REQUEST_HREF}>Dogovorite se za predstavitev</Link>
                  </Button>
                )}
                <Button asChild size="lg" variant="outline" className="rounded-xl px-6 text-base">
                  <Link href="/upravitelj">
                    Oglejte si portal
                    <ArrowRight aria-hidden className="size-5" />
                  </Link>
                </Button>
              </div>
            </div>
            <div className="flex w-full flex-col gap-3 rounded-[20px] bg-mist-100 p-6 md:w-[464px]">
              <p className="text-xs leading-[18px] font-semibold text-mist-700">
                SAMODEJNO PRIPRAVLJENO ZA VSAKO DRAŽBO
              </p>
              <ul className="flex flex-col gap-3">
                {TRUSTEE_DOCUMENTS.map(({ label, Icon }) => (
                  <li
                    key={label}
                    className="flex items-center gap-3 rounded-[14px] border border-mist-300 bg-white py-2 pr-4 pl-2"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-blue-100 text-blue-500">
                      <Icon aria-hidden className="size-[18px]" strokeWidth={1.75} />
                    </span>
                    <span className="flex-1 text-base leading-6 font-medium text-navy">
                      {label}
                    </span>
                    <Download aria-hidden className="size-4 text-mist-700" strokeWidth={1.75} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="wrap flex flex-wrap gap-10 pb-[clamp(80px,10vw,128px)]">
          <h2 className="flex-[0_1_400px] text-[clamp(32px,4.6vw,48px)] leading-[1.25] font-bold tracking-[-0.02em]">
            Pogosta vprašanja
          </h2>
          <div className="min-w-[min(100%,320px)] flex-[1_1_0]">
            <HomeFaq items={FAQ} />
          </div>
        </section>
      </main>
    </>
  );
}
