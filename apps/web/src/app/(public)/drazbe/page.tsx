import { publicService } from '@domik/core';
import {
  LOT_TYPE_SLUG,
  type LotType,
  PUBLIC_PAGE_SIZE,
  publicAuctionQuerySchema,
} from '@domik/shared';
import type { Metadata } from 'next';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { AuctionCard } from '@/components/public/auction-card';
import {
  ActiveFilterChips,
  FilterSidebar,
  MobileFilters,
  SortSelect,
} from '@/components/public/auction-filters';
import {
  FILTER_KEYS,
  type FilterValues,
  filtersHref,
  toFilterValues,
} from '@/components/public/filter-values';
import { Button } from '@/components/ui/button';
import { serviceContext } from '@/server/services';

// Search titles and descriptions for the listing and for each category page (?kategorija=…).
const LIST_SEO = {
  title: 'Dražbe stečajnega premoženja',
  description:
    'Vse objavljene javne dražbe iz stečajnih postopkov v Sloveniji: nepremičnine, vozila, stroji in oprema, zaloge in drugo premoženje. Iščete lahko po kraju, ceni in stanju dražbe.',
};
const CATEGORY_SEO: Record<LotType, { title: string; description: string }> = {
  REAL_ESTATE: {
    title: 'Nepremičnine na dražbi iz stečajev',
    description:
      'Stanovanja, hiše, poslovni prostori in zemljišča iz stečajnih postopkov na javnih spletnih dražbah. Pri vsaki dražbi so izklicna cena, varščina in dokumentacija.',
  },
  VEHICLE: {
    title: 'Vozila na dražbi iz stečajev',
    description:
      'Osebna in tovorna vozila, priklopniki, traktorji in plovila iz stečajnih postopkov na javnih spletnih dražbah.',
  },
  EQUIPMENT: {
    title: 'Stroji in oprema na dražbi iz stečajev',
    description:
      'Obdelovalni stroji, viličarji, pisarniška in gostinska oprema iz stečajnih postopkov na javnih spletnih dražbah.',
  },
  INVENTORY: {
    title: 'Zaloge na dražbi iz stečajev',
    description:
      'Zaloge blaga in materiala iz stečajnih postopkov na javnih spletnih dražbah, na primer vino, oblačila, les in gradbeni material.',
  },
  OTHER: {
    title: 'Drugo premoženje na dražbi iz stečajev',
    description:
      'Blagovne znamke, programska oprema, terjatve, patenti, poslovni deleži in umetnine iz stečajnih postopkov na javnih spletnih dražbah.',
  },
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}): Promise<Metadata> {
  const { kategorija } = publicAuctionQuerySchema.parse(await searchParams);
  if (!kategorija) return { ...LIST_SEO, alternates: { canonical: '/drazbe' } };
  return {
    ...CATEGORY_SEO[kategorija],
    alternates: { canonical: `/drazbe?kategorija=${LOT_TYPE_SLUG[kategorija]}` },
  };
}

type RawParams = Record<string, string | string[] | undefined>;

/** GET form: a new search keeps the other filters and starts again at page 1. */
function SearchBox({ values, className }: { values: FilterValues; className?: string }) {
  return (
    <form
      action="/drazbe"
      role="search"
      className={`flex items-center gap-2 rounded-lg border border-border bg-card py-1 pr-1 pl-4 focus-within:border-brand ${className ?? ''}`}
    >
      {FILTER_KEYS.filter((k) => k !== 'q' && values[k]).map((k) => (
        <input key={k} type="hidden" name={k} value={values[k]} />
      ))}
      <Search className="size-4 shrink-0 text-subtle" aria-hidden />
      <input
        type="search"
        name="q"
        defaultValue={values.q}
        aria-label="Iskanje"
        placeholder="Naziv, kraj ali opr. št."
        maxLength={100}
        className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none placeholder:text-subtle"
      />
      <Button type="submit" className="hidden sm:inline-flex">
        Išči
      </Button>
    </form>
  );
}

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
  // Pages 1..n in one query (one count, one list), not n separate page loads.
  const list = await publicService.listPublicAuctions(
    serviceContext(),
    { ...query, stran: 1 },
    PUBLIC_PAGE_SIZE * shownPages,
  );
  const items = list.items;
  const now = new Date();
  const values = toFilterValues(query);
  const hasMore = items.length < list.total && shownPages < MAX_LOADED_PAGES;
  const moreHref = `${filtersHref(values)}${filtersHref(values).includes('?') ? '&' : '?'}stran=${shownPages + 1}`;

  return (
    <main className="wrap pt-[clamp(28px,4vw,48px)] pb-24">
      <div className="flex flex-col gap-5 min-[860px]:flex-row min-[860px]:items-center min-[860px]:justify-between">
        <h1 className="text-[clamp(34px,5vw,52px)] leading-[1.05] font-bold tracking-[-1.6px]">
          Vse dražbe
        </h1>
        <SearchBox values={values} className="min-[860px]:w-[460px]" />
      </div>

      <div className="mt-3 flex flex-col gap-3 min-[860px]:hidden">
        <div className="flex gap-2">
          <MobileFilters values={values} municipalities={list.municipalities} total={list.total} />
          <SortSelect values={values} compact />
        </div>
        <ActiveFilterChips values={values} />
      </div>

      <div className="mt-7 flex items-start gap-7">
        <FilterSidebar values={values} municipalities={list.municipalities} />

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="hidden min-h-[42px] items-center justify-between gap-4 min-[860px]:flex">
            <ActiveFilterChips values={values} />
            <div className="ml-auto shrink-0">
              <SortSelect values={values} />
            </div>
          </div>

          {list.total === 0 ? (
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
                  <AuctionCard auction={a} now={now} />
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
