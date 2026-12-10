import { type BidKind } from '@domik/shared';
import { canonicalJson, sha256Hex } from '../evidence/canonical';

/**
 * Bid hash chain (court evidence). Exact formats: docs/evidence-format.md.
 *
 * Version 1 (bids stored before 2026-12-10):
 *   sha256(prevHash|auctionId|pseudonym|amountCents|serverTimeISO|seq)
 * Version 2 (all new bids): sha256 of canonical JSON
 *   {amountCents, auctionId, kind, prevHash, pseudonym, registrationId, rulesHash, seq,
 *    serverTime, v: 2}
 * Version 2 adds the kind (BID / ACCEPT / PREEMPTION_MATCH), the registration and the hash of
 * the rules frozen at the start, and removes any doubt about field boundaries.
 */

export const BID_HASH_VERSION = 2;

/** prevHash of the first bid of an auction (matches the DB chain trigger). */
export function genesisHash(auctionId: string): string {
  return sha256Hex(auctionId);
}

export interface BidHashInput {
  hashVersion: number;
  prevHash: string;
  auctionId: string;
  registrationId: string;
  pseudonym: string;
  kind: BidKind;
  amountCents: bigint;
  serverTime: Date;
  seq: number;
}

/**
 * The exact UTF-8 text a bid hash is computed over (also handed to experts as evidence).
 * `rulesHash` is the auction's frozen-rules hash; version 1 does not use it.
 */
export function bidHashPreimage(b: BidHashInput, rulesHash: string | null): string {
  if (b.hashVersion === 1) {
    return [
      b.prevHash,
      b.auctionId,
      b.pseudonym,
      b.amountCents.toString(),
      b.serverTime.toISOString(),
      String(b.seq),
    ].join('|');
  }
  if (b.hashVersion !== 2) throw new Error(`unknown bid hash version ${String(b.hashVersion)}`);
  if (rulesHash === null) throw new Error('a version 2 bid needs the frozen rules hash');
  return canonicalJson({
    v: 2,
    auctionId: b.auctionId,
    seq: b.seq,
    prevHash: b.prevHash,
    registrationId: b.registrationId,
    pseudonym: b.pseudonym,
    kind: b.kind,
    amountCents: b.amountCents.toString(),
    serverTime: b.serverTime.toISOString(),
    rulesHash,
  });
}

export function bidHash(b: BidHashInput, rulesHash: string | null): string {
  return sha256Hex(bidHashPreimage(b, rulesHash));
}

export interface ChainBid extends BidHashInput {
  hash: string;
}

export interface ChainProblem {
  seq: number;
  problem: string;
}

export interface ChainVerification {
  valid: boolean;
  bidCount: number;
  /** Hash of the last bid (or the genesis hash when there are none): the seal of the log. */
  headHash: string;
  problems: ChainProblem[];
}

/**
 * Re-verifies an auction's bid log from scratch: seq must be 1..n without gaps, every prevHash
 * must equal the previous hash and every hash must recompute from the stored data (and, for
 * version 2, the auction's frozen rules). Any tampering — changed amount, time, kind, bidder,
 * deleted or inserted bid, changed rules — is reported.
 */
export function verifyBidChain(
  auctionId: string,
  bids: readonly ChainBid[],
  rulesHash: string | null,
): ChainVerification {
  const problems: ChainProblem[] = [];
  let expectedPrev = genesisHash(auctionId);
  const sorted = [...bids].sort((a, b) => a.seq - b.seq);
  let seenV2 = false;

  sorted.forEach((b, i) => {
    if (b.auctionId !== auctionId) {
      problems.push({ seq: b.seq, problem: 'bid belongs to another auction' });
    }
    if (b.seq !== i + 1) {
      problems.push({ seq: b.seq, problem: `expected seq ${String(i + 1)} (gap or duplicate)` });
    }
    if (b.prevHash !== expectedPrev) {
      problems.push({ seq: b.seq, problem: 'prevHash does not match the previous bid' });
    }
    if (b.hashVersion === 1 && seenV2) {
      problems.push({ seq: b.seq, problem: 'version 1 bid after a version 2 bid' });
    }
    if (b.hashVersion === 2) seenV2 = true;
    let recomputed: string | null = null;
    try {
      recomputed = bidHash({ ...b, auctionId }, rulesHash);
    } catch (e) {
      problems.push({ seq: b.seq, problem: e instanceof Error ? e.message : String(e) });
    }
    if (recomputed !== null && recomputed !== b.hash) {
      problems.push({ seq: b.seq, problem: 'hash does not match the bid data' });
    }
    expectedPrev = b.hash;
  });

  return {
    valid: problems.length === 0,
    bidCount: sorted.length,
    headHash: expectedPrev,
    problems,
  };
}
