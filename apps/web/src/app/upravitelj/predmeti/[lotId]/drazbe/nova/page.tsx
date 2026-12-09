import { auctionService, lotService } from '@domik/core';
import type { Metadata } from 'next';
import { AuctionForm } from '@/components/trustee/auction-form';
import { FormCard, PageHeader } from '@/components/trustee/page-header';
import { Alert } from '@/components/ui/alert';
import { newAuctionFormValues } from '@/server/auction-form-values';
import { serviceContext } from '@/server/services';
import { load, pageId, trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Nova dražba' };

export default async function NewAuctionPage({ params }: { params: Promise<{ lotId: string }> }) {
  const actor = await trusteeActor();
  const lotId = await pageId(params, 'lotId');
  const ctx = serviceContext();
  const { lot } = await load(() => lotService.getLot(ctx, actor, lotId));

  return (
    <>
      <PageHeader
        title="Nova dražba"
        back={{ href: `/upravitelj/predmeti/${lot.id}`, label: lot.title }}
      />
      {lot.isAgricultural && (
        <Alert variant="warning" className="mb-4 max-w-[820px]">
          {auctionService.AGRICULTURAL_NOT_SUPPORTED}
        </Alert>
      )}
      <div className="max-w-[820px]">
        <FormCard title="Pogoji dražbe">
          <AuctionForm lotId={lot.id} initial={newAuctionFormValues(lot, ctx.clock.now())} />
        </FormCard>
      </div>
    </>
  );
}
