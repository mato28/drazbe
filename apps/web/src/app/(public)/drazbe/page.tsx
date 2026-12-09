import { publicService } from '@domik/core';
import { publicAuctionQuerySchema } from '@domik/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AuctionCard } from '@/components/public/auction-card';
import {
  ActiveFilterChips,
  FilterSidebar,
  MobileFilters,
} from '@/components/public/auction-filters';
import { filtersHref, toFilterValues } from '@/components/public/filter-values';
import { Button } from '@/components/ui/button';
import { serviceContext } from '@/server/services';

export const metadata: Metadata = {
  title: 'Vse dražbe',
  description:
    'Seznam objavljenih in potekajočih javnih dražb nepremičnin iz stečajnih postopkov. Filtrirajte po vrsti nepremičnine, kraju, ceni in stanju dražbe.',
  alternates: { canonical: '/drazbe' },
};

type RawParams = Record<string, string | string[] | undefined>;

/** "Naloži več" shows pages 1..n, so a long list stays one shareable URL. */
const MAX_LOADED_PAGES = 20;

export default async function AuctionListPage({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}) {
  const raw = await searchParams;
  const query = publicAuctionQuerySchema.parse(raw);
  const shownPages = Math.min(query.stran, MAX_LOADED_PAGES);
  const ctx = serviceContext();
  const pages = await Promise.all(
    Array.from({ length: shownPages }, (_, i) =>
      publicService.listPublicAuctions(ctx, { ...query, stran: i + 1 }),
    ),
  );
  const first = pages[0];
  if (!first) throw new Error('unreachable: at least one page is always loaded');
  const items = pages.flatMap((p) => p.items);
  const values = toFilterValues(query);
  const hasMore = shownPages < first.pageCount && shownPages < MAX_LOADED_PAGES;
  const moreHref = `${filtersHref(values)}${filtersHref(values).includes('?') ? '&' : '?'}stran=${shownPages + 1}`;

  return (
    <main className="wrap pt-[clamp(28px,4vw,48px)] pb-24">
      <h1 className="text-[clamp(34px,5vw,52px)] leading-[1.05] font-bold tracking-[-1.6px]">
        Vse dražbe
      </h1>

      <div className="mt-5 flex flex-col gap-3 min-[860px]:hidden">
        <div className="flex gap-2">
          <MobileFilters values={values} municipalities={first.municipalities} />
        </div>
        <ActiveFilterChips values={values} />
      </div>

      <div className="mt-7 flex items-start gap-7">
        <FilterSidebar values={values} municipalities={first.municipalities} />

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="hidden min-h-[42px] items-center min-[860px]:flex">
            <ActiveFilterChips values={values} />
          </div>

          {first.total === 0 ? (
            <div className="rounded-3xl border border-border bg-card p-10 text-center">
              <p className="font-semibold">Trenutno ni dražb, ki bi ustrezale izbranim filtrom.</p>
              <Button asChild variant="outline" className="mt-4">
                <Link href="/drazbe">Počisti vse</Link>
              </Button>
            </div>
          ) : (
            <ul className="grid gap-3.5 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3" aria-live="polite">
              {items.map((a) => (
                <li key={a.id}>
                  <AuctionCard auction={a} />
                </li>
              ))}
            </ul>
          )}

          {hasMore && (
            <div className="mt-6 flex justify-center">
              <Button asChild variant="outline" size="lg" className="px-7">
                <Link href={moreHref} scroll={false} rel="next">
                  Naloži več
                </Link>
              </Button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
