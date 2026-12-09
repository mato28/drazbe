import { auctionService, caseService, formatIban, lotSpecs } from '@domik/core';
import { LOT_TYPE_LABEL } from '@domik/shared';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AuctionsTable } from '@/components/trustee/auctions-table';
import { CaseForm } from '@/components/trustee/case-form';
import { DataTable, Td, TitleCell } from '@/components/trustee/data-table';
import { PageHeader } from '@/components/trustee/page-header';
import { Button } from '@/components/ui/button';
import { Pill } from '@/components/ui/pill';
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

function H2({ children }: { children: ReactNode }) {
  return <h2 className="mt-9 mb-3 text-xl font-bold tracking-[-0.4px]">{children}</h2>;
}

export default async function CasePage({
  params,
  searchParams,
}: {
  params: Promise<{ caseId: string }>;
  searchParams: Promise<{ uredi?: string }>;
}) {
  const actor = await trusteeActor();
  const caseId = await pageId(params, 'caseId');
  const { uredi } = await searchParams;
  const ctx = serviceContext();
  const [{ case: c, lots, locked }, all] = await Promise.all([
    load(() => caseService.getCase(ctx, actor, caseId)),
    auctionService.listAuctionOverview(ctx, actor),
  ]);
  const auctions = all.filter((a) => a.caseId === c.id);
  const editing = uredi !== undefined && !locked;
  const newLot = `/upravitelj/postopki/${c.id}/predmeti/nov`;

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

      <H2>Dražbe</H2>
      {auctions.length === 0 ? (
        <p className="text-subtle">Ni dražb. Dražbo ustvarite na strani predmeta prodaje.</p>
      ) : (
        <AuctionsTable auctions={auctions} showCase={false} />
      )}

      <H2>Predmeti prodaje</H2>
      {lots.length === 0 ? (
        <p className="text-subtle">V tem postopku še ni predmetov prodaje.</p>
      ) : (
        <DataTable
          columns={[
            { label: 'Predmet' },
            { label: 'Dražbe', align: 'right' },
            { label: 'Ocenjena vrednost', align: 'right' },
          ]}
        >
          {lots.map((lot) => (
            <tr key={lot.id}>
              <Td>
                <TitleCell
                  href={`/upravitelj/predmeti/${lot.id}`}
                  title={lot.title}
                  sub={(lot.type === 'REAL_ESTATE'
                    ? [lot.address, lot.idZnak && `ID znak ${lot.idZnak}`]
                    : [LOT_TYPE_LABEL[lot.type], lotSpecs(lot)]
                  )
                    .filter(Boolean)
                    .join(' · ')}
                />
                {lot.isAgricultural && (
                  <Pill tone="warning" className="mt-1.5">
                    Kmetijsko zemljišče
                  </Pill>
                )}
              </Td>
              <Td align="right">{auctions.filter((a) => a.lotId === lot.id).length}</Td>
              <Td align="right" className="whitespace-nowrap">
                {lot.appraisalValueCents !== null ? formatEuros(lot.appraisalValueCents) : '–'}
              </Td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}
