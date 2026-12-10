import { type auctionService } from '@domik/core';

type Overview = auctionService.TrusteeAuctionOverview;

/** Where an item of a case stands, for the case page tabs. */
export type ItemStage = 'priprava' | 'aktivne' | 'zakljucene';

export const ITEM_STAGES: { key: ItemStage; label: string; empty: string }[] = [
  { key: 'priprava', label: 'V pripravi', empty: 'Ni predmetov v pripravi.' },
  { key: 'aktivne', label: 'Aktivne', empty: 'Ni objavljenih dražb.' },
  { key: 'zakljucene', label: 'Zaključene', empty: 'Ni zaključenih dražb.' },
];

export interface CaseItem<L> {
  lot: L;
  /** The latest auction of the item, if any. */
  auction: Overview | null;
  stage: ItemStage;
  /** Where the title leads: the auction, or the item while it has none. */
  href: string;
  /** The next thing the trustee has to do for this item. */
  action: { label: string; href: string } | null;
}

const ACTIVE: readonly string[] = ['PUBLISHED', 'REGISTRATION_CLOSED', 'LIVE', 'PREEMPTION'];

/**
 * One row per item with its latest auction (a case usually has one auction per item, a repeated
 * one after an unsuccessful auction). Ordered: in preparation, active, closed; newest first.
 */
export function caseItems<L extends { id: string }>(
  lots: L[],
  auctions: Overview[],
): CaseItem<L>[] {
  const order: ItemStage[] = ['priprava', 'aktivne', 'zakljucene'];
  return lots
    .map((lot): CaseItem<L> => {
      const auction =
        auctions.filter((a) => a.lotId === lot.id).sort((a, b) => b.number - a.number)[0] ?? null;
      const newAuction = `/upravitelj/predmeti/${lot.id}/drazbe/nova`;
      if (!auction) {
        return {
          lot,
          auction,
          stage: 'priprava',
          href: `/upravitelj/predmeti/${lot.id}`,
          action: { label: 'Ustvari dražbo', href: newAuction },
        };
      }
      const href = `/upravitelj/drazbe/${auction.id}`;
      if (auction.status === 'DRAFT') {
        return { lot, auction, stage: 'priprava', href, action: { label: 'Dokončaj', href } };
      }
      if (ACTIVE.includes(auction.status)) {
        return { lot, auction, stage: 'aktivne', href, action: null };
      }
      const repeat = auction.status === 'UNSUCCESSFUL' || auction.status === 'CANCELLED';
      return {
        lot,
        auction,
        stage: 'zakljucene',
        href,
        action: repeat ? { label: 'Ponovi dražbo', href: newAuction } : null,
      };
    })
    .sort(
      (a, b) =>
        order.indexOf(a.stage) - order.indexOf(b.stage) ||
        (b.auction?.number ?? Number.MAX_SAFE_INTEGER) -
          (a.auction?.number ?? Number.MAX_SAFE_INTEGER),
    );
}
