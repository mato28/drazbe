import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import * as auctionService from './auctions/service';
import { advanceAuction } from './bidding/clock';
import { placeBid } from './bidding/engine';
import { verifyAuction } from './bidding/verify';
import { generateAuctionReports } from './post-auction/report';
import { liveAuction, type LiveFixture } from './testing/bidding';
import { ascendingInput, createHarness, type Harness } from './testing/harness';
import { issueTestToken, TestTimestampProvider, testTsaTrust } from './testing/test-tsa';
import { exportBidEvidence } from './timestamping/evidence';
import {
  sealAttemptChains,
  timestampEvidenceStamps,
  timestampPendingBids,
} from './timestamping/service';

let h: Harness;
let tsa: TestTimestampProvider;
beforeAll(() => {
  h = createHarness(inject('databaseUrl'));
});
beforeEach(() => {
  tsa = new TestTimestampProvider(h.clock);
});
afterAll(async () => {
  await h.close();
});

const START = new Date('2030-01-10T09:00:00Z');
const END = new Date('2030-01-10T10:00:00Z');
const job = () => timestampPendingBids({ ...h.ctx, timestamps: tsa }, { limit: 500 });
const seal = () => sealAttemptChains({ ...h.ctx, timestamps: tsa }, { limit: 500 });
const stampEvents = () => timestampEvidenceStamps({ ...h.ctx, timestamps: tsa }, { limit: 500 });

/** Two bids one minute apart, auction still running. */
async function auctionWithBids(): Promise<LiveFixture> {
  const f = await liveAuction(h, ascendingInput(), { bidders: 2 });
  const [b0, b1] = f.bidders;
  h.clock.set(new Date(START.getTime() + 60_000));
  await placeBid(h.ctx, b0!.actor, f.auction.id, {
    amountCents: 10_000_000n,
    idempotencyKey: randomUUID(),
  });
  h.clock.set(new Date(START.getTime() + 120_000));
  await placeBid(h.ctx, b1!.actor, f.auction.id, {
    amountCents: 11_000_000n,
    idempotencyKey: randomUUID(),
  });
  return f;
}
const bidsOf = (id: string) => h.ctx.uow.repos.bids.listByAuction(id);

describe('bid time-stamping (RFC 3161)', () => {
  it('stamps every bid once, logs it, and the tokens verify against the chain', async () => {
    const f = await auctionWithBids();
    h.clock.set(new Date(START.getTime() + 121_000));
    const pass = await job();
    expect(pass.error).toBeNull();

    const bids = await bidsOf(f.auction.id);
    expect(bids.every((b) => b.tsaToken)).toBe(true);
    const tokens = bids.map((b) => b.tsaToken);

    // Idempotent: nothing left for this auction, tokens untouched.
    await job();
    expect((await bidsOf(f.auction.id)).map((b) => b.tsaToken)).toEqual(tokens);

    const log = await h.ctx.uow.repos.auditLog.listForEntity('bid', bids[0]!.id);
    expect(log.map((e) => e.action)).toEqual(['bid.timestamped']);
    expect(log[0]!.after).toMatchObject({ seq: 1 });
    expect(JSON.stringify(log[0]!.after)).toContain('Domik Test TSA');

    const v = (await verifyAuction(h.ctx, f.auction.id))!;
    expect(v.valid).toBe(true);
    expect(v.timestamps.map((t) => [t.seq, t.status])).toEqual([
      [1, 'VALID'],
      [2, 'VALID'],
    ]);
    expect(v.timestamps[1]!.genTime).toEqual(new Date(START.getTime() + 121_000));
  });

  it('a stored token cannot be replaced (append-only trigger + attach-once)', async () => {
    const f = await auctionWithBids();
    await job();
    const [bid] = await bidsOf(f.auction.id);
    expect(await h.ctx.uow.repos.bids.attachTsaToken(bid!.id, 'AAAA')).toBe(false);
    expect((await bidsOf(f.auction.id))[0]!.tsaToken).toBe(bid!.tsaToken);
  });

  it('stops at the first TSA failure and retries on the next pass', async () => {
    const f = await auctionWithBids();
    tsa.failing = true;
    const failed = await job();
    expect(failed).toEqual({ stamped: 0, error: 'test TSA is down' });
    expect(tsa.calls).toBe(1);

    tsa.failing = false;
    await job();
    expect((await bidsOf(f.auction.id)).every((b) => b.tsaToken)).toBe(true);
  });

  it('missing time-stamps are pending, not a verification error', async () => {
    const f = await auctionWithBids();
    const v = (await verifyAuction(h.ctx, f.auction.id))!;
    expect(v.valid).toBe(true);
    expect(v.timestamps.every((t) => t.status === 'PENDING')).toBe(true);
  });

  it('flags a token of another bid (imprint mismatch)', async () => {
    const f = await auctionWithBids();
    const [first, second] = await bidsOf(f.auction.id);
    const tokenOfFirst = issueTestToken(Buffer.from(first!.hash, 'hex'), {
      genTime: h.clock.now(),
    });
    await h.ctx.uow.repos.bids.attachTsaToken(
      second!.id,
      Buffer.from(tokenOfFirst).toString('base64'),
    );
    const v = (await verifyAuction(h.ctx, f.auction.id))!;
    expect(v.valid).toBe(false);
    expect(v.timestamps[1]!.status).toBe('INVALID');
    expect(v.problems).toContainEqual({
      seq: 2,
      problem: 'time-stamp: token does not cover this data (imprint mismatch)',
    });
  });

  it('flags a server clock running ahead of the TSA', async () => {
    const f = await auctionWithBids();
    tsa.offsetMs = -60_000 * 5; // TSA says: 5 minutes earlier than our server time
    await job();
    const v = (await verifyAuction(h.ctx, f.auction.id))!;
    expect(v.valid).toBe(false);
    expect(v.problems[0]?.problem).toMatch(/server time is later than the TSA time/);
  });

  it('a token from an untrusted TSA fails verification', async () => {
    const f = await auctionWithBids();
    await job();
    const v = (await verifyAuction({ ...h.ctx, timestampTrust: [] }, f.auction.id))!;
    expect(v.valid).toBe(false);
    expect(v.timestamps.every((t) => t.status === 'INVALID')).toBe(true);
  });
});

const hasOpenssl = (() => {
  try {
    execFileSync('openssl', ['version']);
    return true;
  } catch {
    return false;
  }
})();
const hasPython = (() => {
  try {
    execFileSync('python3', ['--version']);
    return true;
  } catch {
    return false;
  }
})();

describe('evidence export', () => {
  it.runIf(hasOpenssl)('is verifiable with stock OpenSSL and the bundled checker', async () => {
    const f = await auctionWithBids();
    // A refused attempt (too low) after the bids, then both chains are time-stamped.
    await placeBid(h.ctx, f.bidders[0]!.actor, f.auction.id, {
      amountCents: 1n,
      idempotencyKey: randomUUID(),
    }).catch(() => undefined);
    await job();
    expect((await seal()).error).toBeNull();
    expect((await stampEvents()).error).toBeNull();
    const files = (await exportBidEvidence(h.ctx, f.auction.id, testTsaTrust()))!;
    const dir = mkdtempSync(join(tmpdir(), 'domik-evidence-'));
    const tsVerify = (data: string, token: string) =>
      execFileSync('openssl', [
        'ts',
        '-verify',
        '-data',
        join(dir, data),
        '-token_in',
        '-in',
        join(dir, token),
        '-CAfile',
        join(dir, 'tsa-roots.pem'),
      ]).toString();
    try {
      for (const file of files) {
        mkdirSync(dirname(join(dir, file.name)), { recursive: true });
        writeFileSync(join(dir, file.name), file.bytes);
      }
      const bids = await bidsOf(f.auction.id);
      for (const b of bids) {
        const base = `bids/bid-000${String(b.seq)}`;
        const text = readFileSync(join(dir, `${base}.txt`));
        expect(createHash('sha256').update(text).digest('hex')).toBe(b.hash);
        expect(tsVerify(`${base}.txt`, `${base}.tst`)).toContain('Verification: OK');
      }
      // Chain: bid 2 names the hash of bid 1; both commit to the frozen rules.
      const second = JSON.parse(readFileSync(join(dir, 'bids/bid-0002.txt'), 'utf8')) as {
        prevHash: string;
        rulesHash: string;
        kind: string;
      };
      expect(second).toMatchObject({ prevHash: bids[0]!.hash, kind: 'BID' });
      const rules = readFileSync(join(dir, 'rules.json'));
      expect(createHash('sha256').update(rules).digest('hex')).toBe(second.rulesHash);

      // The seal covers the whole attempt chain, the refused attempt included.
      expect(tsVerify('attempts/attempt-0003.json', 'attempts/seal-0003.tst')).toContain(
        'Verification: OK',
      );
      expect(readFileSync(join(dir, 'attempts/attempt-0003.json'), 'utf8')).toContain('REFUSED');
      // The start is time-stamped with the frozen rules.
      expect(tsVerify('events/event-0001.json', 'events/event-0001.tst')).toContain(
        'Verification: OK',
      );
      expect(readFileSync(join(dir, 'events/event-0001.json'), 'utf8')).toContain(
        `"rulesHash":"${second.rulesHash}"`,
      );
      if (hasPython) {
        expect(execFileSync('python3', [join(dir, 'preveri.py'), dir]).toString()).toContain('OK');
      }
      expect(files.map((x) => x.name)).toContain('README.txt');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('marks a forged bid in the bundled checker', async () => {
    if (!hasPython) return;
    const f = await auctionWithBids();
    const files = (await exportBidEvidence(h.ctx, f.auction.id, testTsaTrust()))!;
    const dir = mkdtempSync(join(tmpdir(), 'domik-evidence-'));
    try {
      for (const file of files) {
        mkdirSync(dirname(join(dir, file.name)), { recursive: true });
        // Relabel bid 2 as an acceptance: the checker must notice.
        const bytes =
          file.name === 'bids/bid-0002.txt'
            ? Buffer.from(Buffer.from(file.bytes).toString('utf8').replace('"BID"', '"ACCEPT"'))
            : file.bytes;
        writeFileSync(join(dir, file.name), bytes);
      }
      let out = '';
      try {
        execFileSync('python3', [join(dir, 'preveri.py'), dir]);
      } catch (e) {
        out = String((e as { stdout?: Buffer }).stdout ?? '');
      }
      expect(out).toContain('PROBLEMS');
      expect(out).toContain('bid-0002.txt');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('auction report and time-stamps', () => {
  async function ended() {
    const f = await auctionWithBids();
    h.clock.set(END);
    await advanceAuction(h.ctx, f.auction.id);
    return f;
  }
  const reportCtx = () => ({ ...h.ctx, timestampWaitSec: 600 });

  it('waits for pending time-stamps, then lists them in the report', async () => {
    const f = await ended();
    expect(await generateAuctionReports(reportCtx(), f.auction.id)).toBeNull();

    await job();
    await seal();
    await stampEvents();
    const reports = await generateAuctionReports(reportCtx(), f.auction.id);
    expect(reports?.full.kind).toBe('AUCTION_REPORT');
    const content = JSON.stringify(h.pdf.rendered.at(-1));
    expect(content).toContain('Časovni žig TSA');
    expect(content).toContain('Časovni žigi (RFC 3161)');
    expect(content).toContain('2 od 2');
    expect(content).toContain('Domik Test TSA');
    expect(content).toContain('Brez napak');
  });

  it('also waits for the seal of the attempt chain and reports rules and attempts', async () => {
    const f = await ended();
    await job();
    expect(await generateAuctionReports(reportCtx(), f.auction.id)).toBeNull();
    await seal();
    await stampEvents();
    expect(await generateAuctionReports(reportCtx(), f.auction.id)).not.toBeNull();
    const content = JSON.stringify(h.pdf.rendered.at(-1));
    expect(content).toContain('vse ponudbe ustrezajo pravilom');
    expect(content).toContain(
      '2 poskusov v verigi, brez napak; zapečateno s časovnim žigom do št. 2',
    );
  });

  it('seals the report anyway once the wait is over, marking missing stamps', async () => {
    const f = await ended();
    h.clock.set(new Date(END.getTime() + 601_000));
    const reports = await generateAuctionReports(reportCtx(), f.auction.id);
    expect(reports).not.toBeNull();
    const content = JSON.stringify(h.pdf.rendered.at(-1));
    expect(content).toContain('manjka');
    expect(content).toContain('brez žiga: 2');
  });
});

describe('time-stamped auction events', () => {
  const kinds = async (id: string) =>
    (await h.ctx.uow.repos.evidenceStamps.listByAuction(id)).map((e) => e.kind);

  it('stamps the start with the frozen rules and the close right after the deciding bid', async () => {
    const f = await auctionWithBids();
    const [start] = await h.ctx.uow.repos.evidenceStamps.listByAuction(f.auction.id);
    const auction = await f.reload();
    expect(JSON.parse(start!.subject)).toMatchObject({
      kind: 'AUCTION_STARTED',
      status: 'LIVE',
      rulesHash: auction.rulesHash,
      bids: { seq: 0 },
      attempts: { seq: 0 },
    });

    // A refused attempt just before the end is inside the closing event.
    h.clock.set(new Date(END.getTime() - 1_000));
    await placeBid(h.ctx, f.bidders[0]!.actor, f.auction.id, {
      amountCents: 1n,
      idempotencyKey: randomUUID(),
    }).catch(() => undefined);
    h.clock.set(END);
    await advanceAuction(h.ctx, f.auction.id);
    const events = await h.ctx.uow.repos.evidenceStamps.listByAuction(f.auction.id);
    expect(events.map((e) => e.kind)).toEqual(['AUCTION_STARTED', 'PHASE_CLOSED']);
    const lastBid = (await bidsOf(f.auction.id)).at(-1)!;
    expect(JSON.parse(events[1]!.subject)).toMatchObject({
      status: 'ENDED',
      at: END.toISOString(),
      bids: { seq: 2, hash: lastBid.hash },
      attempts: { seq: 3 },
      details: { priceCents: '11000000' },
    });

    // Until stamped they are pending; then each verifies against its subject and the chains.
    expect((await verifyAuction(h.ctx, f.auction.id))!.events.map((e) => e.status)).toEqual([
      'PENDING',
      'PENDING',
    ]);
    expect((await stampEvents()).stamped).toBeGreaterThanOrEqual(2);
    const v = (await verifyAuction({ ...h.ctx, timestampTrust: testTsaTrust() }, f.auction.id))!;
    expect(v.events.map((e) => e.status)).toEqual(['VALID', 'VALID']);
    expect(v.valid).toBe(true);
  });

  it('stamps a trustee stop, and the sealed report by the SHA-256 of both PDFs', async () => {
    const f = await auctionWithBids();
    await auctionService.stopAuction(h.ctx, f.trustee, f.auction.id, 'Ustavljeno zaradi napake.');
    expect(await kinds(f.auction.id)).toEqual(['AUCTION_STARTED', 'TRUSTEE_ACTION']);
    const [, stop] = await h.ctx.uow.repos.evidenceStamps.listByAuction(f.auction.id);
    expect(JSON.parse(stop!.subject)).toMatchObject({
      details: {
        action: 'auction.stopped',
        actorUserId: f.trustee.userId,
        reason: 'Ustavljeno zaradi napake.',
        statusBefore: 'LIVE',
      },
      bids: { seq: 2 },
    });

    await job();
    await seal();
    await stampEvents();
    const reports = await generateAuctionReports({ ...h.ctx, timestampWaitSec: 600 }, f.auction.id);
    expect(reports).not.toBeNull();
    const events = await h.ctx.uow.repos.evidenceStamps.listByAuction(f.auction.id);
    expect(events.at(-1)?.kind).toBe('REPORT_SEALED');
    expect(JSON.parse(events.at(-1)!.subject)).toMatchObject({
      details: {
        fullReport: { documentId: reports!.full.id, sha256: reports!.full.sha256 },
        publicReport: { documentId: reports!.public.id, sha256: reports!.public.sha256 },
      },
    });
  });

  it('the database refuses a subject whose hash does not match', async () => {
    const f = await auctionWithBids();
    await expect(
      h.ctx.uow.repos.evidenceStamps.append({
        auctionId: f.auction.id,
        kind: 'PHASE_CLOSED',
        subject: '{"v":1}',
        subjectHash: '0'.repeat(64),
        createdAt: new Date(),
      }),
    ).rejects.toThrow();
  });
});
