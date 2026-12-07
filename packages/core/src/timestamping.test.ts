import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { advanceAuction } from './bidding/clock';
import { placeBid } from './bidding/engine';
import { verifyAuction } from './bidding/verify';
import { generateAuctionReports } from './post-auction/report';
import { liveAuction, type LiveFixture } from './testing/bidding';
import { ascendingInput, createHarness, type Harness } from './testing/harness';
import { issueTestToken, TestTimestampProvider, testTsaTrust } from './testing/test-tsa';
import { exportBidEvidence } from './timestamping/evidence';
import { timestampPendingBids } from './timestamping/service';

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

describe('evidence export', () => {
  it.runIf(hasOpenssl)('is verifiable with stock OpenSSL, bid by bid and as a chain', async () => {
    const f = await auctionWithBids();
    await job();
    const files = (await exportBidEvidence(h.ctx, f.auction.id, testTsaTrust()))!;
    const dir = mkdtempSync(join(tmpdir(), 'domik-evidence-'));
    try {
      for (const file of files) writeFileSync(join(dir, file.name), file.bytes);
      const bids = await bidsOf(f.auction.id);
      for (const b of bids) {
        const base = join(dir, `bid-000${String(b.seq)}`);
        const text = readFileSync(`${base}.txt`);
        expect(createHash('sha256').update(text).digest('hex')).toBe(b.hash);
        const out = execFileSync('openssl', [
          'ts',
          '-verify',
          '-data',
          `${base}.txt`,
          '-token_in',
          '-in',
          `${base}.tst`,
          '-CAfile',
          join(dir, 'tsa-roots.pem'),
        ]).toString();
        expect(out).toContain('Verification: OK');
      }
      // Chain: bid 2 starts with the hash of bid 1.
      expect(readFileSync(join(dir, 'bid-0002.txt'), 'utf8').split('|')[0]).toBe(bids[0]!.hash);
      expect(files.map((x) => x.name)).toContain('README.txt');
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
    const reports = await generateAuctionReports(reportCtx(), f.auction.id);
    expect(reports?.full.kind).toBe('AUCTION_REPORT');
    const content = JSON.stringify(h.pdf.rendered.at(-1));
    expect(content).toContain('Časovni žig TSA');
    expect(content).toContain('Časovni žigi (RFC 3161)');
    expect(content).toContain('2 od 2');
    expect(content).toContain('Domik Test TSA');
    expect(content).toContain('Brez napak');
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
