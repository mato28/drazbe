import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import * as auctionService from './auctions/service';
import * as bidderService from './bidders/service';
import { placeBid } from './bidding/engine';
import * as caseService from './cases/service';
import { type Actor } from './context';
import * as lotService from './lots/service';
import { runEndingSoonReminders, timeLeftLabel } from './notifications/bidder-alerts';
import { renderEmail } from './notifications/templates';
import { liveAuction } from './testing/bidding';
import {
  ascendingInput,
  caseInput,
  createHarness,
  domainError,
  type Harness,
  lotInput,
  NOW,
} from './testing/harness';

let h: Harness;
beforeAll(() => {
  h = createHarness(inject('databaseUrl'));
});
afterAll(async () => {
  await h.close();
});

const START = new Date('2030-01-10T09:00:00Z');
const at = (sec: number): Date => new Date(START.getTime() + sec * 1000);
const bid = (actor: Actor, auctionId: string, amountCents: bigint) =>
  placeBid(h.ctx, actor, auctionId, { amountCents, idempotencyKey: randomUUID() });

async function emailOf(actor: Actor): Promise<string> {
  return (await h.ctx.uow.repos.users.findById(actor.userId))!.email;
}
async function sentTo(template: string, actor: Actor) {
  const email = await emailOf(actor);
  return (await h.ctx.uow.repos.notificationsOutbox.listByTemplate(template)).filter(
    (n) => n.recipient === email,
  );
}

async function bidderWithProfile(): Promise<Actor> {
  const actor = await h.bidder();
  await h.ctx.uow.repos.bidderProfiles.create({
    userId: actor.userId,
    type: 'PERSON',
    fullName: 'Dražitelj Obvestila',
    taxId: '87654326',
    address: 'Slovenska cesta 1, 1000 Ljubljana',
  });
  return actor;
}

describe('notification preferences', () => {
  it('defaults to outbid + ending soon on, no categories; saves and audits changes', async () => {
    const actor = await bidderWithProfile();
    expect(await bidderService.getNotificationPreferences(h.ctx, actor)).toEqual({
      outbid: true,
      endingSoon: true,
      categories: [],
    });
    const saved = await bidderService.saveNotificationPreferences(h.ctx, actor, {
      outbid: false,
      endingSoon: true,
      categories: ['VEHICLE', 'VEHICLE', 'REAL_ESTATE'],
    });
    expect(saved).toEqual({
      outbid: false,
      endingSoon: true,
      categories: ['VEHICLE', 'REAL_ESTATE'],
    });
    const profile = await h.ctx.uow.repos.bidderProfiles.findByUserId(actor.userId);
    const audit = await h.ctx.uow.repos.auditLog.listForEntity('bidder_profile', profile!.id);
    expect(audit.map((a) => a.action)).toContain('bidder_profile.notifications_updated');
  });

  it('needs a bidder profile and the bidder role', async () => {
    const noProfile = await h.bidder();
    const prefs = { outbid: true, endingSoon: true, categories: [] };
    expect(
      (await domainError(bidderService.saveNotificationPreferences(h.ctx, noProfile, prefs))).code,
    ).toBe('CONFLICT');
    const trustee = await h.trustee();
    expect(
      (await domainError(bidderService.saveNotificationPreferences(h.ctx, trustee, prefs))).code,
    ).toBe('FORBIDDEN');
  });
});

describe('outbid email', () => {
  it('goes to the previous leader once per bid, with both amounts and the time left', async () => {
    const f = await liveAuction(h, ascendingInput(), { bidders: 3 });
    const [a, b, c] = f.bidders.map((x) => x.actor) as [Actor, Actor, Actor];
    h.clock.set(at(60));
    await bid(a, f.auction.id, 10_000_000n);
    expect(await sentTo('bid.outbid', a)).toHaveLength(0);

    await bid(b, f.auction.id, 10_100_000n);
    const [toA] = await sentTo('bid.outbid', a);
    expect(toA?.payload).toMatchObject({
      highest: '101.000,00 €',
      yours: '100.000,00 €',
      timeLeft: 'še 59 min',
      settingsUrl: 'https://domik.test/drazitelj/profil#obvestila',
      url: `https://domik.test/drazitelj/drazbe/${f.auction.id}`,
    });
    expect(await sentTo('bid.outbid', b)).toHaveLength(0);

    await bid(c, f.auction.id, 10_200_000n);
    expect(await sentTo('bid.outbid', b)).toHaveLength(1);
    expect(await sentTo('bid.outbid', a)).toHaveLength(1);
  });

  it('is not sent when the bidder switched it off', async () => {
    const f = await liveAuction(h, ascendingInput());
    const [a, b] = f.bidders.map((x) => x.actor) as [Actor, Actor];
    await bidderService.saveNotificationPreferences(h.ctx, a, {
      outbid: false,
      endingSoon: true,
      categories: [],
    });
    h.clock.set(at(60));
    await bid(a, f.auction.id, 10_000_000n);
    await bid(b, f.auction.id, 10_100_000n);
    expect(await sentTo('bid.outbid', a)).toHaveLength(0);
  });
});

describe('"1 uro pred koncem dražbe"', () => {
  it('one email per approved bidder in the last hour; not repeated, not if switched off', async () => {
    const f = await liveAuction(
      h,
      ascendingInput({ endsAt: new Date(START.getTime() + 2 * 3600_000) }),
    );
    const [a, b] = f.bidders.map((x) => x.actor) as [Actor, Actor];
    await bidderService.saveNotificationPreferences(h.ctx, b, {
      outbid: true,
      endingSoon: false,
      categories: [],
    });

    h.clock.set(at(3600 - 60)); // 61 min before the end
    await runEndingSoonReminders(h.ctx);
    expect(await sentTo('auction.ending_soon', a)).toHaveLength(0);

    h.clock.set(at(3600 + 60)); // 59 min before the end
    await runEndingSoonReminders(h.ctx);
    await runEndingSoonReminders(h.ctx);
    const toA = await sentTo('auction.ending_soon', a);
    expect(toA).toHaveLength(1);
    expect(toA[0]?.payload).toMatchObject({ price: '100.000,00 €', endsAt: '10. 1. 2030, 12:00' });
    expect(await sentTo('auction.ending_soon', b)).toHaveLength(0);
  });
});

describe('new auction in a followed category', () => {
  it('is sent on publish to bidders following that category only', async () => {
    const vehicles = await bidderWithProfile();
    const realEstate = await bidderWithProfile();
    await bidderService.saveNotificationPreferences(h.ctx, vehicles, {
      outbid: true,
      endingSoon: true,
      categories: ['VEHICLE'],
    });
    await bidderService.saveNotificationPreferences(h.ctx, realEstate, {
      outbid: true,
      endingSoon: true,
      categories: ['REAL_ESTATE'],
    });

    h.clock.set(NOW);
    const trustee = await h.trustee();
    const c = await caseService.createCase(h.ctx, trustee, caseInput());
    const lot = await lotService.createLot(
      h.ctx,
      trustee,
      c.id,
      lotInput({ type: 'VEHICLE', title: 'Tovornjak MAN', manufacturer: 'MAN' }),
    );
    const draft = await auctionService.createAuction(h.ctx, trustee, lot.id, ascendingInput());
    await auctionService.publishAuction(h.ctx, trustee, draft.id);

    const [mail] = await sentTo('auction.new', vehicles);
    expect(mail?.payload).toMatchObject({
      lotTitle: 'Tovornjak MAN',
      category: 'Vozila',
      url: `https://domik.test/drazbe/${draft.id}`,
    });
    // Other test files publish real-estate auctions concurrently: look at this one only.
    const toRealEstate = await sentTo('auction.new', realEstate);
    expect(toRealEstate.filter((n) => String(n.payload.url).endsWith(draft.id))).toHaveLength(0);
  });
});

describe('templates', () => {
  it('outbid email: design subject, figures, button and settings link', () => {
    const m = renderEmail('bid.outbid', {
      lotTitle: 'MAN TGX, 2019',
      highest: '38.500,00 €',
      yours: '37.000,00 €',
      timeLeft: 'še 1 dan',
      url: 'https://x.test/drazitelj/drazbe/1',
      settingsUrl: 'https://x.test/drazitelj/profil#obvestila',
    });
    expect(m.subject).toBe('Preglasovani ste – MAN TGX, 2019');
    expect(m.html).toContain('Ponudi znova');
    expect(m.html).toContain('Najvišja ponudba');
    expect(m.html).toContain('https://x.test/drazitelj/profil#obvestila');
    expect(m.text).toContain('Vaša ponudba: 37.000,00 €');
  });

  it('time left label', () => {
    const t0 = new Date('2030-01-01T00:00:00Z');
    const plus = (ms: number) => new Date(t0.getTime() + ms);
    expect(timeLeftLabel(t0, plus(30_000))).toBe('manj kot minuta');
    expect(timeLeftLabel(t0, plus(12 * 60_000))).toBe('še 12 min');
    expect(timeLeftLabel(t0, plus(3 * 3600_000))).toBe('še 3 h');
    expect(timeLeftLabel(t0, plus(26 * 3600_000))).toBe('še 1 dan');
    expect(timeLeftLabel(t0, plus(50 * 3600_000))).toBe('še 2 dneva');
    expect(timeLeftLabel(t0, plus(5 * 86_400_000))).toBe('še 5 dni');
  });
});
