import { type X509Certificate } from 'node:crypto';
import { type BiddingContext } from './engine';
import { type ChainVerification, verifyBidChain } from './hash';
import { builtInTrustAnchors } from '../timestamping/trust-anchors';
import { type BidTimestampCheck, checkBidTimestamp } from '../timestamping/service';

export interface AuctionVerification extends ChainVerification {
  auctionId: string;
  /** Final price stored on the auction agrees with the bid log. */
  priceConsistent: boolean;
  /** Trusted (RFC 3161) time-stamp of every bid, in seq order. */
  timestamps: BidTimestampCheck[];
}

export interface VerifyContext extends Pick<BiddingContext, 'uow'> {
  /** Roots of the trusted TSAs; default: the built-in development anchors. */
  timestampTrust?: readonly X509Certificate[];
}

/**
 * Re-verifies the stored bid log of an auction (court evidence): the hash chain, the final
 * price, and every attached time-stamp token. A bid still waiting for its time-stamp is not
 * an error; an invalid token is.
 */
export async function verifyAuction(
  ctx: VerifyContext,
  auctionId: string,
): Promise<AuctionVerification | null> {
  const { repos } = ctx.uow;
  const auction = await repos.auctions.findById(auctionId);
  if (!auction) return null;
  const bids = await repos.bids.listByAuctionWithPseudonym(auctionId);
  const result = verifyBidChain(auctionId, bids);
  const last = bids.at(-1);
  // A pre-emption match equals the highest bid, so the last bid always carries the price.
  const priceConsistent = last
    ? auction.currentPriceCents === last.amountCents
    : auction.type === 'DESCENDING' || auction.currentPriceCents === null;
  const trust = ctx.timestampTrust ?? builtInTrustAnchors();
  const timestamps = bids.map((b) => checkBidTimestamp(b, trust));
  const problems = [
    ...result.problems,
    ...timestamps.flatMap((t) =>
      t.problems.map((p) => ({ seq: t.seq, problem: `time-stamp: ${p}` })),
    ),
  ];
  return {
    ...result,
    problems,
    auctionId,
    priceConsistent,
    timestamps,
    valid: problems.length === 0 && priceConsistent,
  };
}
