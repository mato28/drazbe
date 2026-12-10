import { caseService } from '@domik/core';
import type { Metadata } from 'next';
import { LotForm } from '@/components/trustee/lot-form';
import { NewAuctionSteps } from '@/components/trustee/new-auction-steps';
import { FormCard, PageHeader } from '@/components/trustee/page-header';
import { serviceContext } from '@/server/services';
import { load, pageId, trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Nova dražba' };

export default async function NewLotPage({ params }: { params: Promise<{ caseId: string }> }) {
  const actor = await trusteeActor();
  const caseId = await pageId(params, 'caseId');
  const { case: c } = await load(() => caseService.getCase(serviceContext(), actor, caseId));

  return (
    <>
      <PageHeader
        title="Nova dražba"
        back={{ href: `/upravitelj/postopki/${c.id}`, label: c.debtorName }}
      />
      <NewAuctionSteps current={1} />
      <div className="max-w-[820px]">
        <FormCard n={1} title="Predmet prodaje">
          <LotForm caseId={c.id} />
        </FormCard>
      </div>
    </>
  );
}
