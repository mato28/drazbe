import type { AuctionStatus } from '@domik/shared';
import { type Actor, type ServiceContext } from '../context';
import { requireTrustee } from './access';

/** Auctions that still matter day to day: published, waiting to start or running. */
const ACTIVE: readonly AuctionStatus[] = ['PUBLISHED', 'REGISTRATION_CLOSED', 'LIVE', 'PREEMPTION'];
/** Deposits are still being collected only before the auction starts. */
const COLLECTING: readonly AuctionStatus[] = ['PUBLISHED', 'REGISTRATION_CLOSED'];

export const isActiveAuction = (s: AuctionStatus): boolean => ACTIVE.includes(s);

export interface TrusteeAuctionOverview {
  id: string;
  number: number;
  status: AuctionStatus;
  lotId: string;
  lotTitle: string;
  caseId: string;
  caseNumber: string;
  startsAt: Date;
  endsAt: Date | null;
  closedAt: Date | null;
  startingPriceCents: bigint;
  currentPriceCents: bigint | null;
  /** Registrations that were not rejected. */
  bidders: number;
  /** Registrations whose deposit the trustee has not confirmed, while deposits are collected. */
  awaitingDeposit: number;
}

/** All the trustee's auctions with bidder and open-deposit counts ("Vse dražbe"). */
export async function listAuctionOverview(
  ctx: ServiceContext,
  actor: Actor,
): Promise<TrusteeAuctionOverview[]> {
  const { repos } = ctx.uow;
  const trustee = await requireTrustee(repos, actor);
  const [auctions, counts] = await Promise.all([
    repos.auctions.listByTrustee(trustee.id),
    repos.auctionRegistrations.countsByTrustee(trustee.id),
  ]);
  const byAuction = new Map(counts.map((c) => [c.auctionId, c]));
  return auctions.map((a) => {
    const c = byAuction.get(a.id);
    return {
      id: a.id,
      number: a.number,
      status: a.status,
      lotId: a.lotId,
      lotTitle: a.lotTitle,
      caseId: a.caseId,
      caseNumber: a.caseNumber,
      startsAt: a.startsAt,
      endsAt: a.endsAt,
      closedAt: a.closedAt,
      startingPriceCents: a.startingPriceCents,
      currentPriceCents: a.currentPriceCents,
      bidders: c?.bidders ?? 0,
      awaitingDeposit: c && COLLECTING.includes(a.status) ? c.awaitingDeposit : 0,
    };
  });
}
