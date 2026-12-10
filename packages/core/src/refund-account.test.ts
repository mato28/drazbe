import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import * as bidderService from './bidders/service';
import * as registrationService from './registrations/service';
import { liveAuction, type TestBidder } from './testing/bidding';
import { ascendingInput, createHarness, domainError, type Harness } from './testing/harness';

let h: Harness;
beforeAll(() => {
  h = createHarness(inject('databaseUrl'));
});
afterAll(async () => {
  await h.close();
});

const NLB = 'SI56 0510 0801 2340 041';
const NLB_NORMALIZED = 'SI56051008012340041';

describe('profile refund IBAN (Vračilo varščin)', () => {
  it('validates, saves normalized, audits', async () => {
    const f = await liveAuction(h, ascendingInput(), { bidders: 1, start: false });
    const a = f.bidders[0]!.actor;
    expect((await domainError(bidderService.saveRefundIban(h.ctx, a, 'SI56 1234'))).code).toBe(
      'VALIDATION',
    );
    const row = await bidderService.saveRefundIban(h.ctx, a, NLB);
    expect(row.refundIban).toBe(NLB_NORMALIZED);
    const audit = await h.ctx.uow.repos.auditLog.listForEntity('bidder_profile', row.id);
    expect(audit.map((x) => x.action)).toContain('bidder_profile.refund_iban_set');
  });

  it('fills registrations without an account; keeps an account entered for one auction', async () => {
    const f = await liveAuction(h, ascendingInput(), { bidders: 2, start: false });
    const [a, b] = f.bidders as [TestBidder, TestBidder];
    await h.ctx.uow.repos.auctionRegistrations.update(b.registration.id, {
      refundIban: 'SI56191000000123438',
    });
    await bidderService.saveRefundIban(h.ctx, a.actor, NLB);
    await bidderService.saveRefundIban(h.ctx, b.actor, NLB);
    const regA = await h.ctx.uow.repos.auctionRegistrations.findById(a.registration.id);
    const regB = await h.ctx.uow.repos.auctionRegistrations.findById(b.registration.id);
    expect(regA?.refundIban).toBe(NLB_NORMALIZED);
    expect(regB?.refundIban).toBe('SI56191000000123438');
  });

  it('is copied to new registrations', async () => {
    const first = await liveAuction(h, ascendingInput(), { bidders: 1, start: false });
    const a = first.bidders[0]!.actor;
    await bidderService.saveRefundIban(h.ctx, a, NLB);
    const other = await liveAuction(h, ascendingInput(), { bidders: 0, start: false });
    const reg = await registrationService.registerForAuction(h.ctx, a, other.auction.id);
    expect(reg.refundIban).toBe(NLB_NORMALIZED);
  });
});
