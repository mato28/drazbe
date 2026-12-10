import { type BidderProfileInput } from '@domik/shared';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import * as auctionService from './auctions/service';
import * as identityReview from './bidders/identity-review';
import * as bidderService from './bidders/service';
import * as caseService from './cases/service';
import { type Actor } from './context';
import * as lotService from './lots/service';
import * as registrationService from './registrations/service';
import {
  ascendingInput,
  caseInput,
  createHarness,
  domainError,
  type Harness,
  lotInput,
  PNG_BYTES,
} from './testing/harness';

let h: Harness;
beforeAll(() => {
  h = createHarness(inject('databaseUrl'));
});
afterAll(async () => {
  await h.close();
});

const person = (over: Partial<BidderProfileInput> = {}): BidderProfileInput => ({
  type: 'PERSON',
  fullName: 'Maja Kranjc',
  taxId: '12345679',
  address: 'Slovenska cesta 1, 1000 Ljubljana',
  phone: '041 123 456',
  companyName: null,
  companyRegNo: null,
  representativeName: null,
  actsAsLegalRepresentative: true,
  ...over,
});
const IBAN = 'SI56 0510 0801 2340 041';
const png = (filename: string) => ({ filename, bytes: PNG_BYTES });

async function submitted(): Promise<Actor> {
  const bidder = await h.bidder();
  await bidderService.submitIdentity(h.ctx, bidder, {
    profile: person(),
    refundIban: IBAN,
    idFront: png('IMG_1.png'),
    idBack: png('IMG_2.png'),
  });
  return bidder;
}

async function trusteeWithAuction() {
  const trustee = await h.trustee();
  const c = await caseService.createCase(h.ctx, trustee, caseInput());
  const lot = await lotService.createLot(h.ctx, trustee, c.id, lotInput());
  const draft = await auctionService.createAuction(h.ctx, trustee, lot.id, ascendingInput());
  const auction = await auctionService.publishAuction(h.ctx, trustee, draft.id);
  return { trustee, auction };
}

describe('sign-up step 2: submitIdentity', () => {
  it('stores data, both sides of the ID and the refund IBAN', async () => {
    const bidder = await submitted();
    const o = await bidderService.getOnboarding(h.ctx, bidder);
    expect(o.profile).toMatchObject({
      status: 'PENDING',
      fullName: 'Maja Kranjc',
      refundIban: 'SI56051008012340041',
    });
    expect(o.documents.map((d) => d.filename).sort()).toEqual([
      'osebni-dokument-spredaj.png',
      'osebni-dokument-zadaj.png',
    ]);
    expect(o.missing).toEqual([]);
  });

  it('validates everything first and stores nothing on a mistake', async () => {
    const bidder = await h.bidder();
    const e = await domainError(
      bidderService.submitIdentity(h.ctx, bidder, {
        profile: person({ taxId: '11111111' }),
        refundIban: 'SI56 1234',
        idFront: null,
        idBack: png('b.png'),
      }),
    );
    expect(Object.keys(e.fields ?? {}).sort()).toEqual(['idFront', 'refundIban', 'taxId']);
    expect((await bidderService.getOnboarding(h.ctx, bidder)).profile).toBeNull();
  });
});

describe('trustee identity queue ("Preverjanje identitete")', () => {
  it('lists only bidders who applied to this trustee; counts pending', async () => {
    const { trustee, auction } = await trusteeWithAuction();
    const applied = await submitted();
    const notApplied = await submitted();
    await registrationService.registerForAuction(h.ctx, applied, auction.id);

    const queue = await identityReview.listIdentityQueue(h.ctx, trustee);
    const appliedProfile = (await bidderService.getOnboarding(h.ctx, applied)).profile!;
    const otherProfile = (await bidderService.getOnboarding(h.ctx, notApplied)).profile!;
    expect(queue.map((q) => q.profile.id)).toEqual([appliedProfile.id]);
    expect(queue[0]?.missing).toEqual([]);
    expect(typeof queue[0]?.phone).toBe('string');
    expect(queue[0]?.documents).toHaveLength(2);
    expect(await identityReview.countPendingIdentities(h.ctx, trustee)).toBe(1);

    // Not visible or decidable for a bidder who never applied to this trustee.
    expect(
      (await domainError(identityReview.getIdentityReview(h.ctx, trustee, otherProfile.id))).code,
    ).toBe('NOT_FOUND');
    const stranger = await h.trustee();
    expect(
      (
        await domainError(
          identityReview.decideBidderIdentity(h.ctx, stranger, appliedProfile.id, {
            decision: 'VERIFIED',
          }),
        )
      ).code,
    ).toBe('NOT_FOUND');
  });

  it('verifies or rejects with a reason, audited', async () => {
    const { trustee, auction } = await trusteeWithAuction();
    const a = await submitted();
    const b = await submitted();
    await registrationService.registerForAuction(h.ctx, a, auction.id);
    await registrationService.registerForAuction(h.ctx, b, auction.id);
    const pa = (await bidderService.getOnboarding(h.ctx, a)).profile!;
    const pb = (await bidderService.getOnboarding(h.ctx, b)).profile!;

    const ok = await identityReview.decideBidderIdentity(h.ctx, trustee, pa.id, {
      decision: 'VERIFIED',
    });
    expect(ok).toMatchObject({ status: 'VERIFIED', verifiedBy: trustee.userId });
    const no = await identityReview.decideBidderIdentity(h.ctx, trustee, pb.id, {
      decision: 'REJECTED',
      reason: 'Fotografija dokumenta ni berljiva.',
    });
    expect(no).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Fotografija dokumenta ni berljiva.',
    });
    const audit = await h.ctx.uow.repos.auditLog.listForEntity('bidder_profile', pa.id);
    expect(audit.find((x) => x.action === 'identity.verified')?.after).toMatchObject({
      via: 'identity_queue',
    });
    expect(await identityReview.countPendingIdentities(h.ctx, trustee)).toBe(0);
  });
});
