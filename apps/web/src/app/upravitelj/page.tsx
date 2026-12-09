import { auctionService, caseService } from '@domik/core';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DataTable, Td, TitleCell } from '@/components/trustee/data-table';
import { PageHeader } from '@/components/trustee/page-header';
import { Button } from '@/components/ui/button';
import { CountBadge } from '@/components/ui/pill';
import { serviceContext } from '@/server/services';
import { trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Stečajni dolžniki' };

export default async function TrusteeDashboard() {
  const actor = await trusteeActor();
  const ctx = serviceContext();
  const [cases, auctions] = await Promise.all([
    caseService.listCases(ctx, actor),
    auctionService.listAuctionOverview(ctx, actor),
  ]);

  return (
    <>
      <PageHeader
        title="Stečajni dolžniki"
        actions={
          <Button asChild>
            <Link href="/upravitelj/postopki/nov">
              <Plus aria-hidden />
              Nov stečajni dolžnik
            </Link>
          </Button>
        }
      />

      {cases.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-input p-10 text-center text-subtle">
          Nimate še nobenega postopka. Začnite z gumbom »Nov stečajni dolžnik«.
        </p>
      ) : (
        <DataTable
          columns={[
            { label: 'Dolžnik' },
            { label: 'Sodišče' },
            { label: 'Aktivne dražbe', align: 'right' },
            { label: 'Čakajo varščine', align: 'center' },
          ]}
        >
          {cases.map((c) => {
            const mine = auctions.filter((a) => a.caseId === c.id);
            return (
              <tr key={c.id}>
                <Td>
                  <TitleCell
                    href={`/upravitelj/postopki/${c.id}`}
                    title={c.debtorName}
                    sub={c.caseNumber}
                  />
                </Td>
                <Td className="text-subtle">{c.court}</Td>
                <Td align="right">
                  {mine.filter((a) => auctionService.isActiveAuction(a.status)).length}
                </Td>
                <Td align="center">
                  <CountBadge n={mine.reduce((n, a) => n + a.awaitingDeposit, 0)} />
                </Td>
              </tr>
            );
          })}
        </DataTable>
      )}
    </>
  );
}
