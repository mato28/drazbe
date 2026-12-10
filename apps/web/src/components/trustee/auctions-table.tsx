import { type auctionService } from '@domik/core';
import { DataTable, Td, TitleCell } from '@/components/trustee/data-table';
import { AuctionStatusBadge } from '@/components/trustee/status-badge';
import { CountBadge } from '@/components/ui/pill';
import { formatDayMonth, formatEuros, formatTimeLeft } from '@/lib/format';

type Row = auctionService.TrusteeAuctionOverview;

/** "Konec": time left while live, the start before, the close date after. */
export function auctionEndLabel(a: Row, now: Date): string {
  if (a.status === 'LIVE' || a.status === 'PREEMPTION')
    return (a.endsAt && formatTimeLeft(a.endsAt, now)?.replace(/^še /, '')) ?? '–';
  if (a.status === 'PUBLISHED' || a.status === 'REGISTRATION_CLOSED')
    return `začne ${formatDayMonth(a.startsAt)}`;
  const closed = a.closedAt ?? a.endsAt;
  return closed ? formatDayMonth(closed) : '–';
}

/** The trustee's auctions table (design PortalPregled / PortalPodjetje). */
export function AuctionsTable({
  auctions,
  showCase = true,
}: {
  auctions: Row[];
  showCase?: boolean;
}) {
  const now = new Date();
  return (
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
              sub={showCase ? `${a.caseNumber} · št. ${a.number}` : `št. ${a.number}`}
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
            {auctionEndLabel(a, now)}
          </Td>
        </tr>
      ))}
    </DataTable>
  );
}
