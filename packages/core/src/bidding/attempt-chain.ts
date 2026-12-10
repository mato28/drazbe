import { type X509Certificate } from 'node:crypto';
import type {
  AttemptChainHead,
  AttemptChainLink,
  BidAttemptRow,
  BidAttemptSealRow,
  NewBidAttempt,
} from '@domik/db';
import { canonicalJson, sha256Hex } from '../evidence/canonical';
import { verifyTimeStampToken } from '../timestamping/rfc3161';
import { type ChainProblem } from './hash';

/**
 * Hash chain over every bid attempt of an auction, accepted or refused (court evidence: "my bid
 * was refused" must be checkable). Format: docs/evidence-format.md. The worker seals the chain
 * head with a trusted time-stamp, which covers every attempt up to it.
 */

/** prevHash of an auction's first chained attempt (same as the DB trigger). */
export function attemptsGenesisHash(auctionId: string): string {
  return sha256Hex(`bid_attempts:${auctionId}`);
}

type AttemptData = Pick<
  BidAttemptRow,
  | 'auctionId'
  | 'userId'
  | 'registrationId'
  | 'kind'
  | 'amountCents'
  | 'outcome'
  | 'bidId'
  | 'reasonCode'
  | 'reason'
  | 'receivedAt'
  | 'ipAddress'
  | 'userAgent'
  | 'idempotencyKey'
>;

/** The exact UTF-8 text an attempt hash is computed over. */
export function attemptHashPreimage(a: AttemptData, seq: number, prevHash: string): string {
  return canonicalJson({
    v: 1,
    auctionId: a.auctionId,
    seq,
    prevHash,
    userId: a.userId,
    registrationId: a.registrationId,
    kind: a.kind,
    amountCents: a.amountCents === null ? null : a.amountCents.toString(),
    outcome: a.outcome,
    bidId: a.bidId,
    reasonCode: a.reasonCode,
    reason: a.reason,
    receivedAt: a.receivedAt.toISOString(),
    ipAddress: a.ipAddress,
    userAgent: a.userAgent,
    idempotencyKey: a.idempotencyKey,
  });
}

/** Normalizes optional fields so the hashed text equals what is stored. */
export function attemptRecord(data: NewBidAttempt): AttemptData {
  return {
    auctionId: data.auctionId,
    userId: data.userId,
    registrationId: data.registrationId ?? null,
    kind: data.kind,
    amountCents: data.amountCents ?? null,
    outcome: data.outcome,
    bidId: data.bidId ?? null,
    reasonCode: data.reasonCode ?? null,
    reason: data.reason ?? null,
    receivedAt: data.receivedAt,
    ipAddress: data.ipAddress ?? null,
    userAgent: data.userAgent ?? null,
    idempotencyKey: data.idempotencyKey ?? null,
  };
}

/** Link builder for `bidAttempts.appendChained`. */
export function attemptLink(record: AttemptData) {
  return (head: AttemptChainHead | null): AttemptChainLink => {
    const seq = (head?.seq ?? 0) + 1;
    const prevHash = head?.hash ?? attemptsGenesisHash(record.auctionId);
    return { seq, prevHash, hash: sha256Hex(attemptHashPreimage(record, seq, prevHash)) };
  };
}

export interface AttemptChainVerification {
  valid: boolean;
  /** Chained attempts. */
  count: number;
  /** Attempts recorded before the chain existed (not covered). */
  unchained: number;
  headSeq: number;
  headHash: string;
  /** Highest attempt covered by a valid time-stamp seal (0 = none). */
  sealedUpTo: number;
  lastSealAt: Date | null;
  problems: ChainProblem[];
}

export function verifyAttemptChain(
  auctionId: string,
  attempts: readonly BidAttemptRow[],
  seals: readonly BidAttemptSealRow[],
  trustAnchors: readonly X509Certificate[],
): AttemptChainVerification {
  const problems: ChainProblem[] = [];
  const chained = attempts
    .filter((a) => a.seq !== null)
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const hashBySeq = new Map<number, string>();
  let prev = attemptsGenesisHash(auctionId);
  chained.forEach((a, i) => {
    const seq = a.seq ?? 0;
    if (seq !== i + 1)
      problems.push({ seq, problem: `expected attempt ${String(i + 1)} (gap or duplicate)` });
    if (a.prevHash !== prev)
      problems.push({ seq, problem: 'attempt prevHash does not match the previous attempt' });
    if (
      a.auctionId !== auctionId ||
      sha256Hex(attemptHashPreimage(a, seq, a.prevHash ?? '')) !== a.hash
    ) {
      problems.push({ seq, problem: 'attempt hash does not match the attempt data' });
    }
    hashBySeq.set(seq, a.hash ?? '');
    prev = a.hash ?? '';
  });

  let sealedUpTo = 0;
  let lastSealAt: Date | null = null;
  for (const s of seals) {
    const problem = (p: string) => problems.push({ seq: s.upToSeq, problem: `seal: ${p}` });
    if (hashBySeq.get(s.upToSeq) !== s.headHash) {
      problem('sealed hash is not the hash of that attempt');
      continue;
    }
    const check = verifyTimeStampToken(Buffer.from(s.tsaToken, 'base64'), {
      digest: Buffer.from(s.headHash, 'hex'),
      trustAnchors,
    });
    if (check.problems.length > 0) {
      check.problems.forEach(problem);
      continue;
    }
    if (s.upToSeq > sealedUpTo) {
      sealedUpTo = s.upToSeq;
      lastSealAt = check.info?.genTime ?? null;
    }
  }

  return {
    valid: problems.length === 0,
    count: chained.length,
    unchained: attempts.length - chained.length,
    headSeq: chained.length,
    headHash: prev,
    sealedUpTo,
    lastSealAt,
    problems,
  };
}
