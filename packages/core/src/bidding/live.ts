import type {
  AuctionRegistrationRow,
  AuctionRow,
  BidderProfileRow,
  BidWithPseudonym,
} from '@domik/db';
import { type AuctionStatus, type AuctionType, type BidKind } from '@domik/shared';
import { type Actor } from '../context';
import { notFound } from '../errors';
import { type BiddingContext } from './engine';
import { descendingLevel, eligiblePreemptionHolders, isAscendingMode, minimumBid } from './rules';

/** Bids shown in the live view (the full log is in the auction report). */
export const LIVE_BID_LIMIT = 100;

export interface LiveBid {
  seq: number;
  pseudonym: string;
  amountCents: bigint;
  kind: BidKind;
  serverTime: Date;
}

export interface LiveViewer {
  pseudonym: string;
  /** May act in this auction (approved registration). */
  approved: boolean;
  isLeading: boolean;
  isPreemptionHolder: boolean;
  /** May match the highest bid right now. */
  canMatch: boolean;
}

/** Everything the live auction page shows. Only pseudonyms — never identities. */
export interface LiveAuctionState {
  auctionId: string;
  type: AuctionType;
  status: AuctionStatus;
  /** How bidding works right now. */
  mode: 'ASCENDING' | 'DESCENDING';
  serverTime: Date;
  startsAt: Date;
  endsAt: Date | null;
  startingPriceCents: bigint;
  currentPriceCents: bigint | null;
  /** ASCENDING mode: the lowest valid bid now. */
  minimumBidCents: bigint | null;
  bidIncrementCents: bigint | null;
  /** DESCENDING: the next drop (or, at the floor, when the auction ends without acceptance). */
  nextStepAt: Date | null;
  nextPriceCents: bigint | null;
  floorPriceCents: bigint | null;
  preemptionEndsAt: Date | null;
  leaderPseudonym: string | null;
  bidCount: number;
  bids: LiveBid[];
  closedReason: string | null;
  viewer: LiveViewer | null;
}

/**
 * The shared part of the live view: one load per auction change, whoever is watching.
 * `liveStateFor` turns it into what one viewer sees without touching the database again.
 */
export interface LiveSnapshot {
  auction: AuctionRow;
  /** Newest first, at most LIVE_BID_LIMIT. */
  recentBids: BidWithPseudonym[];
  bidCount: number;
  registrations: (AuctionRegistrationRow & { bidderStatus: BidderProfileRow['status'] })[];
  serverTime: Date;
}

export async function loadLiveSnapshot(
  ctx: BiddingContext,
  auctionId: string,
): Promise<LiveSnapshot> {
  const { repos } = ctx.uow;
  const auction = await repos.auctions.findById(auctionId);
  if (!auction || auction.status === 'DRAFT' || auction.publishedAt === null) {
    throw notFound('Dražba');
  }
  // Only the visible tail of the bid log + a count, so the cost does not grow with the bids.
  const [recentBids, bidCount, registrations] = await Promise.all([
    repos.bids.listRecentWithPseudonym(auctionId, LIVE_BID_LIMIT),
    repos.bids.countByAuction(auctionId),
    repos.auctionRegistrations.listWithBidderStatus(auctionId),
  ]);
  return { auction, recentBids, bidCount, registrations, serverTime: ctx.clock.now() };
}

/** The bidder profile behind a viewer (null for visitors, trustees and admins). */
export async function liveViewerBidderId(
  ctx: BiddingContext,
  actor: Actor | null,
): Promise<string | null> {
  if (actor?.role !== 'BIDDER') return null;
  return (await ctx.uow.repos.bidderProfiles.findByUserId(actor.userId))?.id ?? null;
}

/** What one viewer sees, from the shared snapshot. Pure: no I/O. */
export function liveStateFor(snap: LiveSnapshot, viewerBidderId: string | null): LiveAuctionState {
  const { auction: a, registrations: regs } = snap;
  const leader = regs.find((r) => r.id === a.leadingRegistrationId);
  const ascending = isAscendingMode(a);

  let nextStepAt: Date | null = null;
  let nextPriceCents: bigint | null = null;
  if (a.status === 'LIVE' && !ascending) {
    // From the stored step (what the worker executed), so all viewers agree.
    const s = descendingLevel(a, a.currentStep);
    nextStepAt = s.stepEndsAt;
    nextPriceCents = s.nextPriceCents;
  }

  let viewer: LiveViewer | null = null;
  const reg = viewerBidderId ? regs.find((r) => r.bidderId === viewerBidderId) : undefined;
  if (reg) {
    const approved =
      reg.status === 'APPROVED' && reg.depositStatus === 'PAID' && reg.bidderStatus === 'VERIFIED';
    viewer = {
      pseudonym: reg.pseudonym,
      approved,
      isLeading: a.leadingRegistrationId === reg.id,
      isPreemptionHolder: reg.isPreemptionHolder,
      canMatch:
        approved &&
        a.status === 'PREEMPTION' &&
        eligiblePreemptionHolders(regs, a.leadingRegistrationId).some((r) => r.id === reg.id),
    };
  }

  return {
    auctionId: a.id,
    type: a.type,
    status: a.status,
    mode: ascending ? 'ASCENDING' : 'DESCENDING',
    serverTime: snap.serverTime,
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    startingPriceCents: a.startingPriceCents,
    currentPriceCents: a.currentPriceCents,
    minimumBidCents: a.status === 'LIVE' && ascending ? minimumBid(a) : null,
    bidIncrementCents: a.bidIncrementCents,
    nextStepAt,
    nextPriceCents,
    floorPriceCents: a.floorPriceCents,
    preemptionEndsAt: a.preemptionEndsAt,
    leaderPseudonym: leader?.pseudonym ?? null,
    bidCount: snap.bidCount,
    bids: snap.recentBids.map((b) => ({
      seq: b.seq,
      pseudonym: b.pseudonym,
      amountCents: b.amountCents,
      kind: b.kind,
      serverTime: b.serverTime,
    })),
    closedReason: a.closedReason,
    viewer,
  };
}

/** One viewer's live state (snapshot + viewer in one go; the SSE stream shares snapshots). */
export async function getLiveState(
  ctx: BiddingContext,
  auctionId: string,
  actor: Actor | null,
): Promise<LiveAuctionState> {
  const [snap, viewerBidderId] = await Promise.all([
    loadLiveSnapshot(ctx, auctionId),
    liveViewerBidderId(ctx, actor),
  ]);
  return liveStateFor(snap, viewerBidderId);
}
