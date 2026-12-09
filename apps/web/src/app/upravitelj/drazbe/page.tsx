import { auctionService } from '@domik/core';
import { Clock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DataTable, Td, TitleCell } from '@/components/trustee/data-table';
import { PageHeader } from '@/components/trustee/page-header';
import { AuctionStatusBadge } from '@/components/trustee/status-badge';
import { CountBadge } from '@/components/ui/pill';
import { formatDayMonth, formatEuros, formatTimeLeft } from '@/lib/format';
import { serviceContext } from '@/server/services';
import { trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Dražbe' };

/** "Konec" column: time left while live, the start before, the close date after. */
function endLabel(a: auctionService.TrusteeAuctionOverview, now: Date): string {
  if (a.status === 'LIVE' || a.status === 'PREEMPTION')
    return (a.endsAt && formatTimeLeft(a.endsAt, now)?.replace(/^še /, '')) ?? '–';
  if (a.status === 'PUBLISHED' || a.status === 'REGISTRATION_CLOSED')
    return `začne ${formatDayMonth(a.startsAt)}`;
  const closed = a.closedAt ?? a.endsAt;
  return closed ? formatDayMonth(closed) : '–';
}

export default async function TrusteeAuctionsPage() {
  const actor = await trusteeActor();
  const auctions = await auctionService.listAuctionOverview(serviceContext(), actor);
  const awaiting = auctions.reduce((n, a) => n + a.awaitingDeposit, 0);
  const now = new Date();

  return (
    <>
      <PageHeader title="Dražbe" />
      {awaiting > 0 && (
        <Link
          href="/upravitelj/placila"
          className="mb-5 flex items-center gap-3.5 rounded-2xl border border-[#F5D9A8] bg-warning-bg px-[18px] py-4"
        >
          <span className="flex size-9 items-center justify-center rounded-md bg-card">
            <Clock className="size-[18px] text-warning" aria-hidden />
          </span>
          <span className="flex-1 text-[15px] font-semibold">
            {awaiting === 1 ? '1 varščina čaka' : `${awaiting} varščin čaka`} na potrditev
          </span>
          <span className="text-sm font-semibold text-warning">Preglej →</span>
        </Link>
      )}
      {auctions.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-input p-10 text-center text-subtle">
          Ni dražb. Dražbo ustvarite na strani predmeta prodaje.
        </p>
      ) : (
        <DataTable
          columns={[
            { label: 'Dražba' },
            { label: 'Status' },
            { label: 'Dražitelji', align: 'right' },
            { label: 'Čakajo varščine', align: 'center' },
            { label: 'Cena', align: 'right' },
            { label: 'Konec', align: 'right' },
          ]}
        >
          {auctions.map((a) => (
            <tr key={a.id}>
              <Td>
                <TitleCell
                  href={`/upravitelj/drazbe/${a.id}`}
                  title={a.lotTitle}
                  sub={`${a.caseNumber} · št. ${a.number}`}
                />
              </Td>
              <Td>
                <AuctionStatusBadge status={a.status} />
              </Td>
              <Td align="right">{a.bidders}</Td>
              <Td align="center">
                <CountBadge n={a.awaitingDeposit} />
              </Td>
              <Td align="right" className="font-semibold whitespace-nowrap">
                {formatEuros(a.currentPriceCents ?? a.startingPriceCents)}
              </Td>
              <Td align="right" className="whitespace-nowrap text-subtle">
                {endLabel(a, now)}
              </Td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}
