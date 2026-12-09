import { auctionService } from '@domik/core';
import { Clock } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AuctionsTable } from '@/components/trustee/auctions-table';
import { PageHeader } from '@/components/trustee/page-header';
import { serviceContext } from '@/server/services';
import { trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Dražbe' };

export default async function TrusteeAuctionsPage() {
  const actor = await trusteeActor();
  const auctions = await auctionService.listAuctionOverview(serviceContext(), actor);
  const awaiting = auctions.reduce((n, a) => n + a.awaitingDeposit, 0);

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
        <AuctionsTable auctions={auctions} />
      )}
    </>
  );
}
