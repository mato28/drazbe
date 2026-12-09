import type { AuctionRegistrationRow, AuctionRow } from '@domik/db';
import { type Actor, type ServiceContext } from '../context';
import { currentDeadline } from '../post-auction/sale';
import { saleAmounts } from '../post-auction/terms';

/** Where the bidder stands in one auction they registered for ("Moje dražbe"). */
export type MyAuctionState =
  /** Registered, deposit not yet confirmed by the trustee. */
  | 'DEPOSIT_PENDING'
  /** Deposit confirmed, the trustee has not decided on the registration yet. */
  | 'IN_REVIEW'
  | 'REJECTED'
  /** Approved, the auction has not started. */
  | 'APPROVED'
  /** Live, no bid of theirs yet. */
  | 'LIVE'
  | 'LEADING'
  | 'OUTBID'
  /** Pre-emption phase: they may match the highest bid now. */
  | 'CAN_MATCH'
  /** Highest bid after the main phase; pre-emption holders may still match it. */
  | 'AWAITING_PREEMPTION'
  | 'WON'
  | 'LOST'
  | 'UNSUCCESSFUL'
  | 'CANCELLED';

export type MyAuctionTab = 'active' | 'closed';

const CLOSED: ReadonlySet<MyAuctionState> = new Set([
  'REJECTED',
  'AWAITING_PREEMPTION',
  'WON',
  'LOST',
  'UNSUCCESSFUL',
  'CANCELLED',
]);

export const myAuctionTab = (s: MyAuctionState): MyAuctionTab =>
  CLOSED.has(s) ? 'closed' : 'active';

export interface MyAuctionStateInput {
  auction: Pick<AuctionRow, 'status' | 'leadingRegistrationId'>;
  registration: Pick<
    AuctionRegistrationRow,
    'id' | 'status' | 'depositStatus' | 'isPreemptionHolder'
  >;
  /** Highest bid placed by this registration, null without bids. */
  myBidCents: bigint | null;
  /** The bidder is the buyer of the sale that followed the auction. */
  isBuyer: boolean;
}

export function myAuctionState(i: MyAuctionStateInput): MyAuctionState {
  const { auction: a, registration: r } = i;
  const leading = a.leadingRegistrationId === r.id;
  if (a.status === 'CANCELLED') return 'CANCELLED';
  if (a.status === 'UNSUCCESSFUL') return r.status === 'REJECTED' ? 'REJECTED' : 'UNSUCCESSFUL';
  if (i.isBuyer) return 'WON';
  if (r.status === 'REJECTED') return 'REJECTED';

  const approved = r.status === 'APPROVED' && r.depositStatus !== 'PENDING';
  const started = a.status === 'LIVE' || a.status === 'PREEMPTION' || a.status === 'ENDED';
  if (!approved) {
    if (started) return 'LOST';
    return r.depositStatus === 'PENDING' ? 'DEPOSIT_PENDING' : 'IN_REVIEW';
  }

  switch (a.status) {
    case 'LIVE':
      if (leading) return 'LEADING';
      return i.myBidCents === null ? 'LIVE' : 'OUTBID';
    case 'PREEMPTION':
      if (leading) return 'AWAITING_PREEMPTION';
      return r.isPreemptionHolder ? 'CAN_MATCH' : 'LOST';
    case 'ENDED':
      return leading ? 'WON' : 'LOST';
    default:
      return 'APPROVED';
  }
}

export interface MyAuction {
  auctionId: string;
  lotTitle: string;
  municipality: string | null;
  coverPhotoId: string | null;
  state: MyAuctionState;
  tab: MyAuctionTab;
  startsAt: Date;
  endsAt: Date | null;
  closedAt: Date | null;
  registrationDeadline: Date;
  preemptionEndsAt: Date | null;
  depositCents: bigint;
  depositStatus: AuctionRegistrationRow['depositStatus'];
  refundedAt: Date | null;
  myBidCents: bigint | null;
  highestBidCents: bigint | null;
  /** Buyer only: what is still to pay after the deposit, and the next deadline. */
  sale: { dueCents: bigint; deadline: Date | null } | null;
}

/** The bidder's auctions with their standing in each, newest registration first. */
export async function listMyAuctions(ctx: ServiceContext, actor: Actor): Promise<MyAuction[]> {
  const { repos } = ctx.uow;
  const profile = await repos.bidderProfiles.findByUserId(actor.userId);
  if (actor.role !== 'BIDDER' || !profile) return [];
  const rows = await repos.auctionRegistrations.listByBidder(profile.id);

  const started = (a: (typeof rows)[number]['auction']) =>
    a.status !== 'PUBLISHED' && a.status !== 'REGISTRATION_CLOSED';
  // Three batched queries for the whole list (not one per auction).
  const [coverByLot, highest, sales] = await Promise.all([
    repos.publicAuctions.listCoverPhotoIds(rows.map((r) => r.lotId)),
    repos.bids.highestByAuctions(
      rows.filter((r) => started(r.auction)).map((r) => r.auction.id),
      rows.map((r) => r.registration.id),
    ),
    repos.sales.listByAuctionIds(
      rows.filter((r) => r.auction.status === 'ENDED').map((r) => r.auction.id),
    ),
  ]);
  const highestByAuction = new Map(highest.map((h) => [h.auctionId, h]));
  const saleByAuction = new Map(sales.map((s) => [s.auctionId, s]));

  return rows.map(({ registration: r, auction: a, lotId, lotTitle, municipality }) => {
    const sale = saleByAuction.get(a.id);
    const myBidCents = highestByAuction.get(a.id)?.mineCents ?? null;
    const isBuyer = sale?.buyerRegistrationId === r.id;
    const state = myAuctionState({ auction: a, registration: r, myBidCents, isBuyer });
    return {
      auctionId: a.id,
      lotTitle,
      municipality,
      coverPhotoId: coverByLot.get(lotId) ?? null,
      state,
      tab: myAuctionTab(state),
      startsAt: a.startsAt,
      endsAt: a.endsAt,
      closedAt: a.closedAt,
      registrationDeadline: a.registrationDeadline,
      preemptionEndsAt: a.preemptionEndsAt,
      depositCents: a.depositCents,
      depositStatus: r.depositStatus,
      refundedAt: r.refundedAt,
      myBidCents,
      highestBidCents: highestByAuction.get(a.id)?.highestCents ?? null,
      sale:
        sale && isBuyer
          ? {
              dueCents: saleAmounts(sale).totalDueCents,
              deadline: currentDeadline(sale)?.at ?? null,
            }
          : null,
    };
  });
}
