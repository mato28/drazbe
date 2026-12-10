import { auctionService, lotService } from '@domik/core';
import type { Metadata } from 'next';
import { AuctionForm } from '@/components/trustee/auction-form';
import { NEW_AUCTION_FLAG, NewAuctionSteps } from '@/components/trustee/new-auction-steps';
import { FormCard, PageHeader } from '@/components/trustee/page-header';
import { Alert } from '@/components/ui/alert';
import { formatEuros } from '@/lib/format';
import { newAuctionFormValues, repeatAuctionFormValues } from '@/server/auction-form-values';
import { serviceContext } from '@/server/services';
import { load, pageId, trusteeActor } from '@/server/trustee-page';

// LEGAL-REVIEW: repeated auction of the same item — new court consent, lower starting price — see docs/legal-review.md
export const metadata: Metadata = { title: 'Nova dražba' };

export default async function NewAuctionPage({
  params,
  searchParams,
}: {
  params: Promise<{ lotId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await trusteeActor();
  const lotId = await pageId(params, 'lotId');
  const ctx = serviceContext();
  const { lot, auctions } = await load(() => lotService.getLot(ctx, actor, lotId));
  // Repeating after an unsuccessful or cancelled auction: start from its terms.
  const previous = [...auctions]
    .sort((x, y) => y.number - x.number)
    .find((x) => x.status === 'UNSUCCESSFUL' || x.status === 'CANCELLED');
  const now = ctx.clock.now();
  const guided = (await searchParams)[NEW_AUCTION_FLAG] !== undefined;

  return (
    <>
      <PageHeader
        title="Nova dražba"
        subtitle={guided ? lot.title : undefined}
        back={
          guided
            ? {
                href: `/upravitelj/predmeti/${lot.id}?${NEW_AUCTION_FLAG}`,
                label: 'Fotografije in dokumenti',
              }
            : { href: `/upravitelj/predmeti/${lot.id}`, label: lot.title }
        }
      />
      {guided && <NewAuctionSteps current={3} />}
      {lot.isAgricultural && (
        <Alert variant="warning" className="mb-4 max-w-[820px]">
          {auctionService.AGRICULTURAL_NOT_SUPPORTED}
        </Alert>
      )}
      {previous && (
        <Alert className="mb-4 max-w-[820px]">
          <span className="font-semibold">Ponovna dražba.</span> Pogoji so prepisani iz dražbe št.{' '}
          {previous.number} ({previous.status === 'CANCELLED' ? 'preklicana' : 'neuspešna'},
          izklicna cena {formatEuros(previous.startingPriceCents)}). Preverite datume in ceno ter
          vnesite sklep sodišča o soglasju k ponovni prodaji.
        </Alert>
      )}
      <div className="max-w-[820px]">
        <FormCard title="Pogoji dražbe">
          <AuctionForm
            lotId={lot.id}
            initial={
              previous
                ? repeatAuctionFormValues(previous, lot, now)
                : newAuctionFormValues(lot, now)
            }
          />
        </FormCard>
      </div>
    </>
  );
}
