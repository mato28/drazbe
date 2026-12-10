import type { AuctionRow, EvidenceStampRow, Repositories } from '@domik/db';
import { attemptsGenesisHash } from '../bidding/attempt-chain';
import { genesisHash } from '../bidding/hash';
import { type CanonicalValue, canonicalJson, sha256Hex } from './canonical';

/**
 * Auction events that get their own trusted time-stamp (docs/evidence-format.md):
 * - AUCTION_STARTED: the auction went LIVE with these frozen rules (the price schedule runs
 *   from here);
 * - PHASE_CLOSED: the main phase or the pre-emption phase closed (pre-emption opened, ended,
 *   unsuccessful) — right after the deciding bid or acceptance, with every attempt up to then;
 * - TRUSTEE_ACTION: the trustee stopped or cancelled a published auction;
 * - REPORT_SEALED: the auction report (zapisnik) PDFs, by their SHA-256.
 */
export type EvidenceKind = 'AUCTION_STARTED' | 'PHASE_CLOSED' | 'TRUSTEE_ACTION' | 'REPORT_SEALED';

/**
 * Records an evidence event for the worker to time-stamp. Inside the transaction of the event
 * (holding the auction row lock), so the chain heads are exactly those at that moment.
 */
export async function recordEvidence(
  tx: Repositories,
  auction: Pick<AuctionRow, 'id' | 'status' | 'rulesHash'>,
  kind: EvidenceKind,
  details: Record<string, CanonicalValue>,
  now: Date,
): Promise<EvidenceStampRow> {
  const [lastBid, lastAttempt] = await Promise.all([
    tx.bids.findLast(auction.id),
    tx.bidAttempts.findLast(auction.id),
  ]);
  const subject = canonicalJson({
    v: 1,
    kind,
    auctionId: auction.id,
    at: now.toISOString(),
    status: auction.status,
    rulesHash: auction.rulesHash,
    bids: { seq: lastBid?.seq ?? 0, hash: lastBid?.hash ?? genesisHash(auction.id) },
    attempts: {
      seq: lastAttempt?.seq ?? 0,
      hash: lastAttempt?.hash ?? attemptsGenesisHash(auction.id),
    },
    details,
  });
  return tx.evidenceStamps.append({
    auctionId: auction.id,
    kind,
    subject,
    subjectHash: sha256Hex(subject),
    createdAt: now,
  });
}

/** Parsed subject of an evidence stamp. */
export interface EvidenceSubject {
  v: 1;
  kind: EvidenceKind;
  auctionId: string;
  at: string;
  status: AuctionRow['status'];
  rulesHash: string | null;
  bids: { seq: number; hash: string };
  attempts: { seq: number; hash: string };
  details: Record<string, unknown>;
}
