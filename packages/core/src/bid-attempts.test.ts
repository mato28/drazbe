import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { recordRefusedBidAttempt } from './bidding/attempts';
import { advanceAuction } from './bidding/clock';
import { placeBid } from './bidding/engine';
import { type Actor } from './context';
import { generateAuctionReports } from './post-auction/report';
import { liveAuction } from './testing/bidding';
import { ascendingInput, createHarness, domainError, type Harness } from './testing/harness';

let h: Harness;
beforeAll(() => {
  h = createHarness(inject('databaseUrl'));
});
afterAll(async () => {
  await h.close();
});

const START = new Date('2030-01-10T09:00:00Z');
const END = new Date('2030-01-10T10:00:00Z');
const META = { ipAddress: '203.0.113.7', userAgent: 'Mozilla/5.0 (test)' };
const bid = (actor: Actor, auctionId: string, amountCents: bigint, key = randomUUID()) =>
  placeBid(h.ctx, actor, auctionId, { amountCents, idempotencyKey: key }, META);
const attemptsOf = (id: string) => h.ctx.uow.repos.bidAttempts.listByAuction(id);
const emailOf = async (a: Actor) => (await h.ctx.uow.repos.users.findById(a.userId))!.email;

describe('bid attempts and receipts', () => {
  it('an accepted bid records the attempt with IP/device and e-mails a receipt', async () => {
    const f = await liveAuction(h, ascendingInput());
    const b0 = f.bidders[0]!;
    h.clock.set(new Date(START.getTime() + 60_000));
    const result = await bid(b0.actor, f.auction.id, 10_000_000n);

    const [attempt] = await attemptsOf(f.auction.id);
    expect(attempt).toMatchObject({
      outcome: 'ACCEPTED',
      bidId: result.bid.id,
      kind: 'BID',
      amountCents: 10_000_000n,
      ipAddress: '203.0.113.7',
      userAgent: 'Mozilla/5.0 (test)',
      receivedAt: new Date(START.getTime() + 60_000),
      pseudonym: b0.registration.pseudonym,
    });

    const receipts = (
      await h.ctx.uow.repos.notificationsOutbox.listByTemplate('bid.receipt')
    ).filter((r) => (r.payload as { hash?: string }).hash === result.bid.hash);
    expect(receipts).toHaveLength(1);
    expect(receipts[0]!.recipient).toBe(await emailOf(b0.actor));
    expect(receipts[0]!.payload).toMatchObject({ amount: '100.000,00 €', seq: '1' });
  });

  it('records refusals (too low, too late) with the reason shown to the bidder', async () => {
    const f = await liveAuction(h, ascendingInput());
    const [b0, b1] = f.bidders;
    h.clock.set(new Date(START.getTime() + 60_000));
    await bid(b0!.actor, f.auction.id, 10_000_000n);
    const tooLow = await domainError(bid(b1!.actor, f.auction.id, 10_000_001n));
    expect(tooLow.code).toBe('VALIDATION');

    h.clock.set(END);
    const late = await domainError(bid(b1!.actor, f.auction.id, 20_000_000n));
    expect(late.code).toBe('CONFLICT');

    const refused = (await attemptsOf(f.auction.id)).filter((a) => a.outcome === 'REFUSED');
    expect(refused.map((a) => [a.reasonCode, a.amountCents, a.reason])).toEqual([
      ['VALIDATION', 10_000_001n, tooLow.message],
      ['CONFLICT', 20_000_000n, late.message],
    ]);
    expect(refused[1]).toMatchObject({
      registrationId: b1!.registration.id,
      receivedAt: END,
      ipAddress: '203.0.113.7',
      bidId: null,
    });
    // Refusals create no bid and no receipt.
    expect(await h.ctx.uow.repos.bids.listByAuction(f.auction.id)).toHaveLength(1);
  });

  it('records a user who is not registered for the auction; ignores unknown auctions', async () => {
    const f = await liveAuction(h, ascendingInput());
    const stranger = await h.bidder();
    h.clock.set(new Date(START.getTime() + 60_000));
    expect((await domainError(bid(stranger, f.auction.id, 10_000_000n))).code).toBe('FORBIDDEN');
    const [row] = await attemptsOf(f.auction.id);
    expect(row).toMatchObject({ outcome: 'REFUSED', registrationId: null, pseudonym: null });

    const unknown = randomUUID();
    expect((await domainError(bid(stranger, unknown, 1n))).code).toBe('NOT_FOUND');
    expect(await attemptsOf(unknown)).toEqual([]);
  });

  it('an idempotent retry adds no attempt and no second receipt', async () => {
    const f = await liveAuction(h, ascendingInput());
    const b0 = f.bidders[0]!;
    h.clock.set(new Date(START.getTime() + 60_000));
    const key = randomUUID();
    const first = await bid(b0.actor, f.auction.id, 10_000_000n, key);
    const again = await bid(b0.actor, f.auction.id, 10_000_000n, key);
    expect(again.duplicate).toBe(true);
    expect(await attemptsOf(f.auction.id)).toHaveLength(1);
    const receipts = (
      await h.ctx.uow.repos.notificationsOutbox.listByTemplate('bid.receipt')
    ).filter((r) => (r.payload as { hash?: string }).hash === first.bid.hash);
    expect(receipts).toHaveLength(1);
  });

  it('rate-limited attempts (recorded by the web layer) and refusals appear in the report', async () => {
    const f = await liveAuction(h, ascendingInput());
    const [b0, b1] = f.bidders;
    h.clock.set(new Date(START.getTime() + 60_000));
    await bid(b0!.actor, f.auction.id, 10_000_000n);
    await recordRefusedBidAttempt(
      h.ctx,
      b1!.actor,
      f.auction.id,
      { kind: 'BID', amountCents: 11_000_000n, idempotencyKey: randomUUID() },
      { code: 'RATE_LIMITED', message: 'Preveč zahtev v kratkem času.' },
      META,
      h.clock.now(),
    );
    h.clock.set(END);
    await advanceAuction(h.ctx, f.auction.id);
    await generateAuctionReports(h.ctx, f.auction.id);
    const [publicReport, fullReport] = h.pdf.rendered.slice(-2).map((c) => JSON.stringify(c));
    for (const content of [publicReport, fullReport]) {
      expect(content).toContain('Zavrnjeni poskusi oddaje ponudb (1)');
      expect(content).toContain('Preveč zahtev v kratkem času.');
      expect(content).not.toContain('203.0.113.7'); // IP stays in the database
    }
    expect(fullReport).toContain(`${b1!.registration.pseudonym} – `);
  });
});
