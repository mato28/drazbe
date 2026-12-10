import { type X509Certificate } from 'node:crypto';
import { type BiddingContext } from './engine';
import { type ChainVerification, verifyBidChain } from './hash';
import { parseFrozenRules } from '../auctions/frozen-rules';
import { sha256Hex } from '../evidence/canonical';
import { type AttemptChainVerification, verifyAttemptChain } from './attempt-chain';
import { checkBidsAgainstRules } from './rule-check';
import { builtInTrustAnchors } from '../timestamping/trust-anchors';
import { type BidTimestampCheck, checkBidTimestamp } from '../timestamping/service';

export interface AuctionVerification extends ChainVerification {
  auctionId: string;
  /** Final price stored on the auction agrees with the bid log. */
  priceConsistent: boolean;
  /** Trusted (RFC 3161) time-stamp of every bid, in seq order. */
  timestamps: BidTimestampCheck[];
  /** sha256 of the rules frozen at the start (null: started before rules were frozen). */
  rulesHash: string | null;
  /** Every bid was re-checked against the frozen rules. */
  rulesChecked: boolean;
  /** Chain of all bid attempts (accepted and refused) and its time-stamp seals. */
  attempts: AttemptChainVerification;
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
  const [bids, attempts, seals] = await Promise.all([
    repos.bids.listByAuctionWithPseudonym(auctionId),
    repos.bidAttempts.listByAuction(auctionId),
    repos.bidAttempts.listSeals(auctionId),
  ]);
  const result = verifyBidChain(auctionId, bids, auction.rulesHash);
  const rules = parseFrozenRules(auction.rulesSnapshot);
  const ruleProblems = [];
  if (auction.rulesHash !== null) {
    if (!auction.rulesSnapshot || sha256Hex(auction.rulesSnapshot) !== auction.rulesHash) {
      ruleProblems.push({ seq: 0, problem: 'frozen rules do not match their hash' });
    } else if (rules?.auctionId !== auctionId) {
      ruleProblems.push({ seq: 0, problem: 'frozen rules are not readable' });
    } else {
      ruleProblems.push(
        ...checkBidsAgainstRules(rules, bids).map((p) => ({
          ...p,
          problem: `rules: ${p.problem}`,
        })),
      );
    }
  }
  const last = bids.at(-1);
  // A pre-emption match equals the highest bid, so the last bid always carries the price.
  const priceConsistent = last
    ? auction.currentPriceCents === last.amountCents
    : auction.type === 'DESCENDING' || auction.currentPriceCents === null;
  const trust = ctx.timestampTrust ?? builtInTrustAnchors();
  const timestamps = bids.map((b) => checkBidTimestamp(b, trust));
  const attemptCheck = verifyAttemptChain(auctionId, attempts, seals, trust);
  const problems = [
    ...result.problems,
    ...ruleProblems,
    ...attemptCheck.problems.map((p) => ({ ...p, problem: `attempts: ${p.problem}` })),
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
    rulesHash: auction.rulesHash,
    rulesChecked: rules !== null && ruleProblems.length === 0,
    attempts: attemptCheck,
    valid: problems.length === 0 && priceConsistent,
  };
}
