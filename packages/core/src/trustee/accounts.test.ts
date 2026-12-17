import { randomUUID } from 'node:crypto';
import { trusteeAccessRequestSchema, trusteeAccountInputSchema } from '@domik/shared';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createHarness, domainError, type Harness, NOW } from '../testing/harness';
import { renderEmail } from '../notifications/templates';
import { requestTrusteeAccess } from './access-requests';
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

const sentTo = async (template: string, email: string) =>
  (await h.ctx.uow.repos.notificationsOutbox.listByTemplate(template)).filter(
    (m) => m.recipient.toLowerCase() === email.toLowerCase(),
  );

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
    const mail = await sentTo('trustee.account_created', data.email);
    expect(mail.map((m) => m.payload)).toEqual([
      { name: 'Mojca Upraviteljica', newUser: true, url: `${h.ctx.appUrl}/pozabljeno-geslo` },
    ]);
  });

  it('existing bidder account: promoted to TRUSTEE, same user', async () => {
    const bidder = await h.bidder();
    const email = (await h.ctx.uow.repos.users.findById(bidder.userId))!.email;
    const r = await createTrusteeAccount(h.ctx, input({ email }));
    expect(r.newUser).toBe(false);
    expect(r.user).toMatchObject({ id: bidder.userId, role: 'TRUSTEE' });
    const mail = await sentTo('trustee.account_created', email);
    expect(mail[0]?.payload).toMatchObject({ newUser: false });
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

describe('requestTrusteeAccess', () => {
  const request = (over: Record<string, unknown> = {}) =>
    trusteeAccessRequestSchema.parse({
      name: 'Janez Upravitelj',
      email: `Janez-${randomUUID()}@Example.si`,
      phone: '041 123 456',
      licenseNumber: 'SU-1/2020',
      firmName: '',
      message: 'Zanima me predstavitev.',
      ...over,
    });

  it('emails the request to the operator, once per address per day', async () => {
    const data = request();
    expect(await requestTrusteeAccess(h.ctx, data, 'operator@slobid.test')).toBe(true);
    expect(await requestTrusteeAccess(h.ctx, data, 'operator@slobid.test')).toBe(false);
    const mail = (
      await h.ctx.uow.repos.notificationsOutbox.listByTemplate('trustee.access_requested')
    ).filter((m) => m.payload.email === data.email);
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ recipient: 'operator@slobid.test' });
    expect(mail[0]?.payload).toMatchObject({
      name: 'Janez Upravitelj',
      phone: '+38641123456',
      licenseNumber: 'SU-1/2020',
      firmName: null,
      message: 'Zanima me predstavitev.',
    });
    expect(() => renderEmail('trustee.access_requested', mail[0]?.payload)).not.toThrow();
  });

  it('drops a request with the honeypot filled', async () => {
    const data = request({ website: 'http://spam.example' });
    expect(await requestTrusteeAccess(h.ctx, data, 'operator@slobid.test')).toBe(false);
    const mail = (
      await h.ctx.uow.repos.notificationsOutbox.listByTemplate('trustee.access_requested')
    ).filter((m) => m.payload.email === data.email);
    expect(mail).toHaveLength(0);
  });
});
