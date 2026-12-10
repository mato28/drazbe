import { createHash, type X509Certificate } from 'node:crypto';
import type { BidRow, EvidenceStampRow } from '@domik/db';
import { type EvidenceSubject } from '../evidence/events';
import { type ServiceContext } from '../context';
import { type TimestampProvider } from './provider';
import { verifyTimeStampToken } from './rfc3161';

export interface TimestampJobContext extends Pick<ServiceContext, 'uow' | 'clock'> {
  timestamps: TimestampProvider;
}

export interface TimestampPass {
  stamped: number;
  /** First failure of the pass (the pass stops there; the next one retries). */
  error: string | null;
}

/**
 * Worker job: obtains a trusted time-stamp for every bid that has none yet, oldest first.
 * The token covers the bid's chain hash, which itself commits to the bid data and server time,
 * so it proves the bid existed, unchanged, no later than the TSA's genTime. Attaching the
 * token is the only update the bids trigger allows, and only once.
 */
export async function timestampPendingBids(
  ctx: TimestampJobContext,
  { limit = 50 }: { limit?: number } = {},
): Promise<TimestampPass> {
  const pending = await ctx.uow.repos.bids.listMissingTimestamp(limit);
  let stamped = 0;
  for (const bid of pending) {
    let result;
    try {
      result = await ctx.timestamps.stamp(Buffer.from(bid.hash, 'hex'));
    } catch (e) {
      // TSA down or misbehaving: stop instead of hammering it with every pending bid.
      return { stamped, error: e instanceof Error ? e.message : String(e) };
    }
    if (!result) break; // time-stamping disabled
    const token = Buffer.from(result.token).toString('base64');
    await ctx.uow.transaction(async (repos) => {
      if (!(await repos.bids.attachTsaToken(bid.id, token))) return; // another worker won
      await repos.auditLog.append({
        actorId: null,
        entity: 'bid',
        entityId: bid.id,
        action: 'bid.timestamped',
        after: {
          auctionId: bid.auctionId,
          seq: bid.seq,
          tsa: result.info.tsaName,
          genTime: result.info.genTime.toISOString(),
          serialNumber: result.info.serialNumber,
          policy: result.info.policy,
        },
        at: ctx.clock.now(),
      });
    });
    stamped++;
  }
  return { stamped, error: null };
}

/**
 * Worker job: time-stamps the head of every auction's attempt chain that has new attempts
 * since its last seal. One token covers all attempts up to the head (each links to the one
 * before), so refused attempts — also those after the last bid — get trusted time evidence
 * without a TSA request per attempt.
 */
export async function sealAttemptChains(
  ctx: TimestampJobContext,
  { limit = 50 }: { limit?: number } = {},
): Promise<TimestampPass> {
  const heads = await ctx.uow.repos.bidAttempts.listUnsealedHeads(limit);
  let stamped = 0;
  for (const head of heads) {
    let result;
    try {
      result = await ctx.timestamps.stamp(Buffer.from(head.hash, 'hex'));
    } catch (e) {
      return { stamped, error: e instanceof Error ? e.message : String(e) };
    }
    if (!result) break; // time-stamping disabled
    await ctx.uow.repos.bidAttempts.appendSeal({
      auctionId: head.auctionId,
      upToSeq: head.seq,
      headHash: head.hash,
      tsaToken: Buffer.from(result.token).toString('base64'),
      sealedAt: ctx.clock.now(),
    });
    stamped++;
  }
  return { stamped, error: null };
}

/**
 * Worker job: time-stamps recorded auction events (start, close, trustee action, sealed report;
 * see evidence/events.ts). The token covers sha256(subject).
 */
export async function timestampEvidenceStamps(
  ctx: TimestampJobContext,
  { limit = 50 }: { limit?: number } = {},
): Promise<TimestampPass> {
  const pending = await ctx.uow.repos.evidenceStamps.listMissingTimestamp(limit);
  let stamped = 0;
  for (const row of pending) {
    let result;
    try {
      result = await ctx.timestamps.stamp(Buffer.from(row.subjectHash, 'hex'));
    } catch (e) {
      return { stamped, error: e instanceof Error ? e.message : String(e) };
    }
    if (!result) break; // time-stamping disabled
    const token = Buffer.from(result.token).toString('base64');
    if (await ctx.uow.repos.evidenceStamps.attachTsaToken(row.id, token)) stamped++;
  }
  return { stamped, error: null };
}

/**
 * Server time may run ahead of the TSA by at most this much. More means the server clock
 * was wrong (or the time was forged); the bid then fails verification.
 */
export const MAX_SERVER_AHEAD_MS = 5_000;

export type BidTimestampStatus = 'VALID' | 'INVALID' | 'PENDING';

export interface BidTimestampCheck {
  seq: number;
  status: BidTimestampStatus;
  genTime: Date | null;
  tsaName: string | null;
  serialNumber: string | null;
  problems: string[];
}

/** Verifies the stored time-stamp token of one bid against its hash and server time. */
export function checkBidTimestamp(
  bid: Pick<BidRow, 'seq' | 'hash' | 'serverTime' | 'tsaToken'>,
  trustAnchors: readonly X509Certificate[],
): BidTimestampCheck {
  if (!bid.tsaToken) {
    return {
      seq: bid.seq,
      status: 'PENDING',
      genTime: null,
      tsaName: null,
      serialNumber: null,
      problems: [],
    };
  }
  const check = verifyTimeStampToken(Buffer.from(bid.tsaToken, 'base64'), {
    digest: Buffer.from(bid.hash, 'hex'),
    trustAnchors,
  });
  const problems = [...check.problems];
  if (check.info && bid.serverTime.getTime() - check.info.genTime.getTime() > MAX_SERVER_AHEAD_MS) {
    problems.push('server time is later than the TSA time (server clock ahead?)');
  }
  return {
    seq: bid.seq,
    status: problems.length === 0 ? 'VALID' : 'INVALID',
    genTime: check.info?.genTime ?? null,
    tsaName: check.info?.tsaName ?? null,
    serialNumber: check.info?.serialNumber ?? null,
    problems,
  };
}

export interface EvidenceStampCheck {
  seq: number;
  kind: string;
  at: Date;
  status: BidTimestampStatus;
  genTime: Date | null;
  tsaName: string | null;
  problems: string[];
}

/**
 * Verifies one evidence stamp: its subject hash, that the chain heads it names are really in the
 * chains, and its time-stamp token (the event time may not be later than the TSA time).
 */
export function checkEvidenceStamp(
  row: Pick<
    EvidenceStampRow,
    'seq' | 'kind' | 'subject' | 'subjectHash' | 'tsaToken' | 'auctionId'
  >,
  chains: { bids: ReadonlyMap<number, string>; attempts: ReadonlyMap<number, string> },
  trustAnchors: readonly X509Certificate[],
): EvidenceStampCheck {
  const problems: string[] = [];
  let at = new Date(NaN);
  if (createHash('sha256').update(row.subject, 'utf8').digest('hex') !== row.subjectHash) {
    problems.push('subject hash does not match the subject');
  }
  try {
    const subject = JSON.parse(row.subject) as EvidenceSubject;
    at = new Date(subject.at);
    if (subject.auctionId !== row.auctionId || subject.kind !== row.kind) {
      problems.push('subject names another auction or kind');
    }
    if (chains.bids.get(subject.bids.seq) !== subject.bids.hash) {
      problems.push(`bid chain head ${String(subject.bids.seq)} is not in the bid chain`);
    }
    if (chains.attempts.get(subject.attempts.seq) !== subject.attempts.hash) {
      problems.push(
        `attempt chain head ${String(subject.attempts.seq)} is not in the attempt chain`,
      );
    }
  } catch {
    problems.push('subject is not readable');
  }
  if (!row.tsaToken) {
    return {
      seq: row.seq,
      kind: row.kind,
      at,
      status: 'PENDING',
      genTime: null,
      tsaName: null,
      problems,
    };
  }
  const check = verifyTimeStampToken(Buffer.from(row.tsaToken, 'base64'), {
    digest: Buffer.from(row.subjectHash, 'hex'),
    trustAnchors,
  });
  problems.push(...check.problems);
  if (check.info && at.getTime() - check.info.genTime.getTime() > MAX_SERVER_AHEAD_MS) {
    problems.push('event time is later than the TSA time (server clock ahead?)');
  }
  return {
    seq: row.seq,
    kind: row.kind,
    at,
    status: problems.length === 0 ? 'VALID' : 'INVALID',
    genTime: check.info?.genTime ?? null,
    tsaName: check.info?.tsaName ?? null,
    problems,
  };
}
