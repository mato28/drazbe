import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type FrozenRules } from '../auctions/frozen-rules';
import { canonicalJson } from '../evidence/canonical';
import {
  attemptHashPreimage,
  attemptLink,
  attemptsGenesisHash,
  verifyAttemptChain,
} from './attempt-chain';
import { bidHash, bidHashPreimage, type ChainBid, genesisHash, verifyBidChain } from './hash';
import { checkBidsAgainstRules, descendingPriceAt } from './rule-check';

const AUCTION = '0b8a4c55-3f7e-4a63-9d0c-5a1f2e7b9c01';
const RULES_HASH = 'a'.repeat(64);
const REG = (n: number) => `00000000-0000-4000-8000-00000000000${String(n)}`;
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

function chain(n: number, version = 2): ChainBid[] {
  const out: ChainBid[] = [];
  let prev = genesisHash(AUCTION);
  for (let seq = 1; seq <= n; seq++) {
    const b = {
      hashVersion: version,
      prevHash: prev,
      auctionId: AUCTION,
      registrationId: REG((seq % 2) + 1),
      pseudonym: `Dražitelj ${String((seq % 2) + 1)}`,
      kind: 'BID' as const,
      amountCents: 10_000_000n + BigInt(seq) * 100_000n,
      serverTime: new Date(Date.UTC(2030, 0, 10, 9, 0, seq)),
      seq,
    };
    const hash = bidHash(b, RULES_HASH);
    out.push({ ...b, hash });
    prev = hash;
  }
  return out;
}

describe('canonical JSON', () => {
  it('sorts keys, has no whitespace, keeps UTF-8 and rejects non-integers', () => {
    expect(canonicalJson({ b: 1, a: ['ž', null, true], c: { y: '"', x: 2 } })).toBe(
      '{"a":["ž",null,true],"b":1,"c":{"x":2,"y":"\\""}}',
    );
    expect(() => canonicalJson({ a: 1.5 })).toThrow();
  });
});

describe('bid hash chain', () => {
  it('genesis is sha256 of the auction id (same as the DB trigger)', () => {
    expect(genesisHash(AUCTION)).toBe(sha(AUCTION));
  });

  it('version 1: sha256(prevHash|auctionId|pseudonym|amountCents|serverTimeISO|seq)', () => {
    const [b] = chain(1, 1);
    expect(b?.hash).toBe(
      sha(`${genesisHash(AUCTION)}|${AUCTION}|Dražitelj 2|10100000|2030-01-10T09:00:01.000Z|1`),
    );
  });

  it('version 2: sha256 of the documented canonical JSON', () => {
    const [b] = chain(1);
    const text =
      `{"amountCents":"10100000","auctionId":"${AUCTION}","kind":"BID",` +
      `"prevHash":"${genesisHash(AUCTION)}","pseudonym":"Dražitelj 2",` +
      `"registrationId":"${REG(2)}","rulesHash":"${RULES_HASH}","seq":1,` +
      `"serverTime":"2030-01-10T09:00:01.000Z","v":2}`;
    expect(b && bidHashPreimage(b, RULES_HASH)).toBe(text);
    expect(b?.hash).toBe(sha(text));
  });

  it('verifies an intact chain', () => {
    const bids = chain(5);
    expect(verifyBidChain(AUCTION, bids, RULES_HASH)).toEqual({
      valid: true,
      bidCount: 5,
      headHash: bids[4]?.hash,
      problems: [],
    });
    expect(verifyBidChain(AUCTION, [], null)).toMatchObject({
      valid: true,
      headHash: genesisHash(AUCTION),
    });
  });

  it.each([
    ['amount', { amountCents: 1n }],
    ['kind (BID relabelled as ACCEPT)', { kind: 'ACCEPT' as const }],
    ['registration', { registrationId: REG(9) }],
  ])('detects a changed %s', (_, change) => {
    const bids = chain(3);
    bids[1] = { ...bids[1]!, ...change };
    expect(verifyBidChain(AUCTION, bids, RULES_HASH).problems).toEqual([
      { seq: 2, problem: 'hash does not match the bid data' },
    ]);
  });

  it('detects other frozen rules than the ones the bids committed to', () => {
    expect(verifyBidChain(AUCTION, chain(2), 'b'.repeat(64)).valid).toBe(false);
    expect(verifyBidChain(AUCTION, chain(2), null).problems[0]?.problem).toMatch(/frozen rules/);
  });

  it('detects a changed time even if the hash is recomputed', () => {
    const bids = chain(3);
    const forged = { ...bids[1]!, serverTime: new Date(Date.UTC(2030, 0, 10, 8)) };
    bids[1] = { ...forged, hash: bidHash(forged, RULES_HASH) };
    expect(verifyBidChain(AUCTION, bids, RULES_HASH).problems).toEqual([
      { seq: 3, problem: 'prevHash does not match the previous bid' },
    ]);
  });

  it('detects a deleted bid and a downgrade to version 1', () => {
    const bids = chain(4);
    bids.splice(1, 1);
    expect(verifyBidChain(AUCTION, bids, RULES_HASH).problems.map((p) => p.seq)).toContain(3);
    const v1after = [...chain(1), ...chain(2, 1).slice(1)];
    expect(verifyBidChain(AUCTION, v1after, RULES_HASH).valid).toBe(false);
  });
});

const descending: FrozenRules = {
  v: 1,
  auctionId: AUCTION,
  number: 1002,
  type: 'DESCENDING',
  startsAt: '2030-01-10T09:00:00.000Z',
  endsAt: '2030-01-10T09:18:00.000Z',
  startingPriceCents: '13000000',
  bidIncrementCents: '100000',
  priceDecrementCents: '500000',
  floorPriceCents: '9000000',
  stepDurationSec: 120,
  extensionWindowSec: 120,
  extensionSec: 120,
  continuationMinSec: 60,
  switchToAscendingOnAccept: true,
  preemptionEnabled: true,
  preemptionWindowSec: 600,
  depositCents: '1300000',
};
const at = (min: number, sec = 0) => new Date(Date.UTC(2030, 0, 10, 9, min, sec));
const bid = (seq: number, kind: ChainBid['kind'], amount: bigint, t: Date, reg = 1) => ({
  seq,
  kind,
  amountCents: amount,
  serverTime: t,
  registrationId: REG(reg),
});

describe('bids replayed against the frozen rules', () => {
  it('computes the descending price from the rules alone', () => {
    expect(descendingPriceAt(descending, at(0).getTime())).toBe(13_000_000n);
    expect(descendingPriceAt(descending, at(4, 59).getTime())).toBe(12_000_000n);
    expect(descendingPriceAt(descending, at(16).getTime())).toBe(9_000_000n);
    expect(descendingPriceAt(descending, at(18).getTime())).toBeNull();
  });

  it('accepts a correct log: accept at the due price, then outbidding with extensions', () => {
    expect(
      checkBidsAgainstRules(descending, [
        bid(1, 'ACCEPT', 12_000_000n, at(4, 30), 1),
        bid(2, 'BID', 12_100_000n, at(5, 0), 2),
        bid(3, 'BID', 12_200_000n, at(6, 0), 1),
        bid(4, 'PREEMPTION_MATCH', 12_200_000n, at(9, 0), 3),
      ]),
    ).toEqual([]);
  });

  it('flags an accept at a price that was not due, a too-low bid and outbidding oneself', () => {
    const problems = checkBidsAgainstRules(descending, [
      bid(1, 'ACCEPT', 11_500_000n, at(4, 30), 1),
      bid(2, 'BID', 11_550_000n, at(5), 2),
      bid(3, 'BID', 11_700_000n, at(5, 10), 2),
    ]).map((p) => `${String(p.seq)}: ${p.problem}`);
    expect(problems).toEqual([
      '1: accepted 11500000, but the price due was 12000000',
      '2: bid below the minimum 11600000',
      '3: bidder outbid their own bid',
    ]);
  });

  it('flags a bid after the (extended) end', () => {
    const ascending: FrozenRules = {
      ...descending,
      type: 'ASCENDING',
      endsAt: at(30).toISOString(),
    };
    expect(
      checkBidsAgainstRules(ascending, [
        bid(1, 'BID', 13_000_000n, at(29), 1), // extends to 09:31
        bid(2, 'BID', 13_100_000n, at(30, 30), 2), // still allowed
        bid(3, 'BID', 13_200_000n, at(33), 1), // end was 09:32:30
      ]).map((p) => p.seq),
    ).toEqual([3]);
  });
});

describe('attempt chain', () => {
  const record = (n: number) => ({
    auctionId: AUCTION,
    userId: REG(1),
    registrationId: REG(1),
    kind: 'BID' as const,
    amountCents: BigInt(n),
    outcome: 'REFUSED' as const,
    bidId: null,
    reasonCode: 'VALIDATION',
    reason: 'Ponudba je prenizka.',
    receivedAt: at(1, n),
    ipAddress: '203.0.113.7',
    userAgent: 'test',
    idempotencyKey: null,
  });
  function attempts(n: number) {
    const rows = [];
    let head: { seq: number; hash: string } | null = null;
    for (let i = 1; i <= n; i++) {
      const link = attemptLink(record(i))(head);
      rows.push({ ...record(i), id: String(i), ...link });
      head = { seq: link.seq, hash: link.hash };
    }
    return rows;
  }

  it('links attempts from sha256("bid_attempts:" + auctionId) and verifies them', () => {
    const rows = attempts(3);
    expect(rows[0]?.prevHash).toBe(sha(`bid_attempts:${AUCTION}`));
    expect(attemptsGenesisHash(AUCTION)).toBe(rows[0]?.prevHash);
    expect(rows[0]?.hash).toBe(sha(attemptHashPreimage(record(1), 1, rows[0]?.prevHash ?? '')));
    expect(verifyAttemptChain(AUCTION, rows, [], [])).toMatchObject({
      valid: true,
      count: 3,
      sealedUpTo: 0,
      headHash: rows[2]?.hash,
    });
  });

  it('detects a changed refusal reason and a deleted attempt', () => {
    const rows = attempts(3);
    const changed = rows.map((r, i) => (i === 1 ? { ...r, reason: 'Prepozno.' } : r));
    expect(verifyAttemptChain(AUCTION, changed, [], []).problems.map((p) => p.seq)).toEqual([2]);
    const deleted = rows.filter((_, i) => i !== 1);
    expect(verifyAttemptChain(AUCTION, deleted, [], []).valid).toBe(false);
  });
});
