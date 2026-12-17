import { randomUUID } from 'node:crypto';
import { trusteeAccountInputSchema } from '@domik/shared';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createHarness, domainError, type Harness, NOW } from '../testing/harness';
import { createTrusteeAccount } from './accounts';

let h: Harness;
beforeAll(() => {
  h = createHarness(inject('databaseUrl'));
});
afterAll(async () => {
  await h.close();
});

const input = (over: Record<string, unknown> = {}) =>
  trusteeAccountInputSchema.parse({
    email: `Upravitelj-${randomUUID()}@Example.si`,
    name: 'Mojca Upraviteljica',
    licenseNumber: `SU-${randomUUID().slice(0, 8)}`,
    licenseIssuedOn: '2018-05-03',
    firmName: 'Mojca d.o.o.',
    taxId: 'SI 1234 5679',
    ...over,
  });

describe('createTrusteeAccount', () => {
  it('new email: a TRUSTEE user without a password and a verified trustee profile', async () => {
    const data = input();
    const r = await createTrusteeAccount(h.ctx, data);
    expect(r.newUser).toBe(true);
    expect(r.user).toMatchObject({ email: data.email, role: 'TRUSTEE', emailVerified: false });
    expect(r.user.email).toBe(r.user.email.toLowerCase());
    expect(r.trustee).toMatchObject({
      userId: r.user.id,
      name: 'Mojca Upraviteljica',
      licenseNumber: data.licenseNumber,
      licenseIssuedOn: '2018-05-03',
      taxId: '12345679',
      verifiedAt: NOW,
    });
    const audit = await h.ctx.uow.repos.auditLog.listForEntity('trustee', r.trustee.id);
    expect(audit.map((a) => a.action)).toEqual(['trustee.created']);
  });

  it('existing bidder account: promoted to TRUSTEE, same user', async () => {
    const bidder = await h.bidder();
    const email = (await h.ctx.uow.repos.users.findById(bidder.userId))!.email;
    const r = await createTrusteeAccount(h.ctx, input({ email }));
    expect(r.newUser).toBe(false);
    expect(r.user).toMatchObject({ id: bidder.userId, role: 'TRUSTEE' });
    const audit = await h.ctx.uow.repos.auditLog.listForEntity('trustee', r.trustee.id);
    expect(audit.map((a) => a.action)).toEqual(['trustee.created_from_bidder']);
  });

  it('refuses an existing trustee, a used licence and an invalid tax number', async () => {
    const first = await createTrusteeAccount(h.ctx, input());
    expect(
      (await domainError(createTrusteeAccount(h.ctx, input({ email: first.user.email })))).code,
    ).toBe('CONFLICT');
    expect(
      (
        await domainError(
          createTrusteeAccount(h.ctx, input({ licenseNumber: first.trustee.licenseNumber })),
        )
      ).code,
    ).toBe('CONFLICT');
    const bad = await domainError(createTrusteeAccount(h.ctx, input({ taxId: '12345678' })));
    expect(bad.fields?.taxId).toBe('Davčna številka ni veljavna.');
  });
});
