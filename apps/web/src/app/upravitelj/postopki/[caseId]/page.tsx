import { auctionService, caseService, formatIban } from '@domik/core';
import { LOT_TYPE_LABEL } from '@domik/shared';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { auctionEndLabel } from '@/components/trustee/auctions-table';
import {
  type CaseItem,
  caseItems,
  type ItemStage,
  ITEM_STAGES,
} from '@/components/trustee/case-items';
import { CaseForm } from '@/components/trustee/case-form';
import { DataTable, Td, TitleCell } from '@/components/trustee/data-table';
import { PageHeader } from '@/components/trustee/page-header';
import { Button } from '@/components/ui/button';
import { CountBadge, Pill } from '@/components/ui/pill';
import { TabsNav } from '@/components/ui/tabs-nav';
import { AuctionStatusBadge } from '@/components/trustee/status-badge';
import { formatEuros } from '@/lib/format';
import { toCaseDto } from '@/server/dto';
import { serviceContext } from '@/server/services';
import { load, pageId, trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Stečajni dolžnik' };

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-subtle">{label}</div>
      <div className="mt-0.5 text-[15px] font-semibold break-words">{children}</div>
    </div>
  );
}

type Lot = Awaited<ReturnType<typeof caseService.getCase>>['lots'][number];

/** Second line: what and where, the auction number, and a way to the item once it has one. */
function itemSub(i: CaseItem<Lot>): ReactNode {
  const lot = i.lot;
  const text = [
    lot.type === 'REAL_ESTATE' ? lot.address : LOT_TYPE_LABEL[lot.type],
    i.auction ? `št. ${String(i.auction.number)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  if (!i.auction) return text;
  return (
    <>
      {text && `${text} · `}
      <Link href={`/upravitelj/predmeti/${lot.id}`} className="text-link hover:underline">
        Predmet prodaje
      </Link>
    </>
  );
}

/** One row per item with its latest auction and the next step (design PortalPodjetje). */
function ItemsTable({ items, now }: { items: CaseItem<Lot>[]; now: Date }) {
  return (
    <>
      <ItemCards items={items} now={now} />
      <div className="hidden md:block">
        <ItemRows items={items} now={now} />
      </div>
    </>
  );
}

const price = (i: CaseItem<Lot>) =>
  i.auction
    ? formatEuros(i.auction.currentPriceCents ?? i.auction.startingPriceCents)
    : i.lot.appraisalValueCents !== null
      ? formatEuros(i.lot.appraisalValueCents)
      : null;

/** Phones: one card per item instead of a seven-column table. */
function ItemCards({ items, now }: { items: CaseItem<Lot>[]; now: Date }) {
  return (
    <ul className="grid gap-2.5 md:hidden">
      {items.map((i) => (
        <li key={i.lot.id} className="rounded-2xl border border-border bg-card p-4">
          <TitleCell href={i.href} title={i.lot.title} sub={itemSub(i)} />
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            {i.auction ? (
              <AuctionStatusBadge status={i.auction.status} />
            ) : (
              <Pill tone="neutral">Brez dražbe</Pill>
            )}
            {price(i) && <span className="font-semibold">{price(i)}</span>}
            {i.auction && <span className="text-subtle">{auctionEndLabel(i.auction, now)}</span>}
            {(i.auction?.awaitingDeposit ?? 0) > 0 && (
              <span className="text-warning">čaka varščin: {i.auction?.awaitingDeposit}</span>
            )}
          </div>
          {i.action && (
            <Link
              href={i.action.href}
              className="mt-3 inline-block text-sm font-semibold text-link"
            >
              {i.action.label} →
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function ItemRows({ items, now }: { items: CaseItem<Lot>[]; now: Date }) {
  return (
    <DataTable
      columns={[
        { label: 'Dražba' },
        { label: 'Status' },
        { label: 'Dražitelji', align: 'right' },
        { label: 'Čakajo varščine', align: 'center' },
        { label: 'Cena', align: 'right' },
        { label: 'Konec', align: 'right' },
        { label: '', align: 'right' },
      ]}
    >
      {items.map((i) => (
        <tr key={i.lot.id}>
          <Td>
            <TitleCell href={i.href} title={i.lot.title} sub={itemSub(i)} />
            {i.lot.isAgricultural && (
              <Pill tone="warning" className="mt-1.5">
                Kmetijsko zemljišče
              </Pill>
            )}
          </Td>
          <Td>
            {i.auction ? (
              <AuctionStatusBadge status={i.auction.status} />
            ) : (
              <Pill tone="neutral">Brez dražbe</Pill>
            )}
          </Td>
          <Td align="right">{i.auction ? i.auction.bidders : '–'}</Td>
          <Td align="center">
            <CountBadge n={i.auction?.awaitingDeposit ?? 0} />
          </Td>
          <Td align="right" className="font-semibold whitespace-nowrap">
            {price(i) ?? '–'}
          </Td>
          <Td align="right" className="whitespace-nowrap text-subtle">
            {i.auction ? auctionEndLabel(i.auction, now) : '–'}
          </Td>
          <Td align="right" className="whitespace-nowrap">
            {i.action && (
              <Link href={i.action.href} className="text-sm font-semibold text-link">
                {i.action.label} →
              </Link>
            )}
          </Td>
        </tr>
      ))}
    </DataTable>
  );
}

function EmptyState({ href }: { href: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-input bg-card px-6 py-12 text-center">
      <p className="font-semibold">V tem postopku še ni dražb.</p>
      <p className="mt-1 text-subtle">
        Dodajte predmet prodaje, fotografije in dokumente ter nastavite pogoje dražbe.
      </p>
      <Button asChild className="mt-5">
        <Link href={href}>
          <Plus aria-hidden />
          Nova dražba
        </Link>
      </Button>
    </div>
  );
}

export default async function CasePage({
  params,
  searchParams,
}: {
  params: Promise<{ caseId: string }>;
  searchParams: Promise<{ uredi?: string; prikaz?: string }>;
}) {
  const actor = await trusteeActor();
  const caseId = await pageId(params, 'caseId');
  const { uredi, prikaz } = await searchParams;
  const ctx = serviceContext();
  const [{ case: c, lots, locked }, all] = await Promise.all([
    load(() => caseService.getCase(ctx, actor, caseId)),
    auctionService.listAuctionOverview(ctx, actor),
  ]);
  const auctions = all.filter((a) => a.caseId === c.id);
  const editing = uredi !== undefined && !locked;
  const newLot = `/upravitelj/postopki/${c.id}/predmeti/nov`;
  const here = `/upravitelj/postopki/${c.id}`;
  const items = caseItems(lots, auctions);
  const tab = ITEM_STAGES.some((s) => s.key === prikaz) ? (prikaz as ItemStage) : 'vse';
  const shown = tab === 'vse' ? items : items.filter((i) => i.stage === tab);
  const counts = Object.fromEntries(
    ITEM_STAGES.map((s) => [s.key, items.filter((i) => i.stage === s.key).length]),
  ) as Record<ItemStage, number>;

  return (
    <>
      <PageHeader
        title={c.debtorName}
        back={{ href: '/upravitelj', label: 'Stečajni dolžniki' }}
        actions={
          <Button asChild>
            <Link href={newLot}>
              <Plus aria-hidden />
              Nova dražba
            </Link>
          </Button>
        }
      />

      {editing ? (
        <section className="rounded-3xl border border-border bg-card p-6">
          <CaseForm initial={toCaseDto(c)} cancelHref={`/upravitelj/postopki/${c.id}`} />
        </section>
      ) : (
        <section className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-3xl border border-border bg-card px-[22px] py-[18px]">
          <div className="grid flex-1 gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
            <Fact label="Opravilna številka">{c.caseNumber}</Fact>
            <Fact label="Sodišče">{c.court}</Fact>
            <Fact label="Davčna številka">{c.debtorTaxId}</Fact>
            <Fact label="TRR za varščine">{formatIban(c.estateIban)}</Fact>
          </div>
          {locked ? (
            <span
              className="text-sm text-subtle"
              title="Podatkov ni mogoče spreminjati, ker je v postopku objavljena dražba."
            >
              Zaklenjeno
            </span>
          ) : (
            <Link
              href={`/upravitelj/postopki/${c.id}?uredi`}
              className="text-[15px] font-semibold text-link"
            >
              Uredi
            </Link>
          )}
        </section>
      )}

      <div className="mt-9 mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h2 className="text-xl font-bold tracking-[-0.4px]">Dražbe</h2>
      </div>
      {items.length === 0 ? (
        <EmptyState href={newLot} />
      ) : (
        <>
          <TabsNav
            className="mb-4"
            current={tab}
            tabs={[
              { key: 'vse', label: `Vse (${String(items.length)})`, href: here },
              ...ITEM_STAGES.map((s) => ({
                key: s.key,
                label: `${s.label} (${String(counts[s.key])})`,
                href: `${here}?prikaz=${s.key}`,
              })),
            ]}
          />
          {shown.length === 0 ? (
            <p className="rounded-2xl border border-border bg-card px-5 py-8 text-center text-subtle">
              {ITEM_STAGES.find((s) => s.key === tab)?.empty}
            </p>
          ) : (
            <ItemsTable items={shown} now={new Date()} />
          )}
        </>
      )}
    </>
  );
}
