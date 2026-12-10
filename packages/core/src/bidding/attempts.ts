import type { AuctionRow, NewBidAttempt, Repositories } from '@domik/db';
import { BID_KIND_LABEL, type BidKind, formatCents } from '@domik/shared';
import { type Actor, type ServiceContext } from '../context';
import { attemptLink, attemptRecord } from './attempt-chain';
import { DomainError } from '../errors';
import { bidderAuctionUrl } from '../post-auction/settlement';
import { formatTimestamp } from '../time-format';

/** Where a bid request came from (court evidence; personal data, not shown to other bidders). */
export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export const NO_REQUEST_META: RequestMeta = { ipAddress: null, userAgent: null };

/** What the bidder tried to do. */
export interface BidAttempt {
  kind: BidKind;
  /** Amount bid, or the price the bidder confirmed. */
  amountCents: bigint;
  idempotencyKey: string;
}

export interface Refusal {
  /** DomainError code, RATE_LIMITED, or INTERNAL. */
  code: string;
  message: string;
}

const clip = (s: string | null, max: number) => (s === null ? null : s.slice(0, max));

/** Appends an attempt as the next link of the auction's attempt chain. */
function appendAttempt(repos: Repositories, data: NewBidAttempt) {
  return repos.bidAttempts.appendChained(data, attemptLink(attemptRecord(data)));
}

/**
 * Records a refused attempt (outside the rolled-back bid transaction). Recording must never
 * change what the bidder is told, so a failure here is swallowed and the refusal still goes out.
 */
export async function recordRefusedBidAttempt(
  ctx: Pick<ServiceContext, 'uow'>,
  actor: Actor,
  auctionId: string,
  attempt: BidAttempt,
  refusal: Refusal,
  meta: RequestMeta,
  receivedAt: Date,
): Promise<void> {
  try {
    const { repos } = ctx.uow;
    if (!(await repos.auctions.findById(auctionId))) return; // nothing to attach it to
    const profile = await repos.bidderProfiles.findByUserId(actor.userId);
    const registration = profile
      ? await repos.auctionRegistrations.findByAuctionAndBidder(auctionId, profile.id)
      : undefined;
    await appendAttempt(repos, {
      auctionId,
      userId: actor.userId,
      registrationId: registration?.id ?? null,
      kind: attempt.kind,
      amountCents: attempt.amountCents,
      outcome: 'REFUSED',
      reasonCode: refusal.code,
      reason: clip(refusal.message, 500),
      receivedAt,
      ipAddress: clip(meta.ipAddress, 64),
      userAgent: clip(meta.userAgent, 500),
      idempotencyKey: attempt.idempotencyKey,
    });
  } catch {
    // Deliberately ignored: see above.
  }
}

/**
 * Runs a bid operation and, if the engine refuses it, records the refusal with the time the
 * request was received. Unknown auctions (NOT_FOUND) are not recorded: there is no auction
 * row to attach them to.
 */
export async function withAttemptLog<T>(
  ctx: Pick<ServiceContext, 'uow' | 'clock'>,
  actor: Actor,
  auctionId: string,
  attempt: BidAttempt,
  meta: RequestMeta,
  run: (receivedAt: Date) => Promise<T>,
): Promise<T> {
  const receivedAt = ctx.clock.now();
  try {
    return await run(receivedAt);
  } catch (e) {
    if (!(e instanceof DomainError && e.code === 'NOT_FOUND')) {
      const refusal =
        e instanceof DomainError
          ? { code: e.code, message: e.message }
          : { code: 'INTERNAL', message: e instanceof Error ? e.message : String(e) };
      await recordRefusedBidAttempt(ctx, actor, auctionId, attempt, refusal, meta, receivedAt);
    }
    throw e;
  }
}

/**
 * Inside the bid transaction: the accepted attempt (with request metadata) and the receipt
 * e-mail to the bidder, so a bidder can never say they were not told what they bid.
 */
export async function recordAcceptedAttempt(
  tx: Repositories,
  appUrl: string,
  actor: Actor,
  auction: AuctionRow,
  bid: {
    id: string;
    seq: number;
    kind: BidKind;
    amountCents: bigint;
    serverTime: Date;
    pseudonym: string;
    hash: string;
    registrationId: string;
  },
  attempt: BidAttempt,
  meta: RequestMeta,
  receivedAt: Date,
): Promise<void> {
  await appendAttempt(tx, {
    auctionId: auction.id,
    userId: actor.userId,
    registrationId: bid.registrationId,
    kind: attempt.kind,
    amountCents: attempt.amountCents,
    outcome: 'ACCEPTED',
    bidId: bid.id,
    receivedAt,
    ipAddress: clip(meta.ipAddress, 64),
    userAgent: clip(meta.userAgent, 500),
    idempotencyKey: attempt.idempotencyKey,
  });
  const user = await tx.users.findById(actor.userId);
  if (!user) return;
  await tx.notificationsOutbox.enqueue({
    template: 'bid.receipt',
    recipient: user.email,
    payload: {
      lotTitle: (await tx.lots.findById(auction.lotId))?.title ?? '',
      kind: BID_KIND_LABEL[bid.kind],
      amount: formatCents(bid.amountCents),
      serverTime: formatTimestamp(bid.serverTime),
      seq: String(bid.seq),
      pseudonym: bid.pseudonym,
      hash: bid.hash,
      url: bidderAuctionUrl(appUrl, auction.id),
    },
    dedupeKey: `bid.receipt:${bid.id}`,
  });
}
