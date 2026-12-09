import { PermanentEmailError } from '@domik/core';
import { describe, expect, it, vi } from 'vitest';
import { createResendMailer } from './mailer';

const email = {
  to: 'kupec@test.local',
  subject: 'Varščina potrjena – Slobid',
  text: 'Besedilo',
  html: '<p>Besedilo</p>',
  idempotencyKey: '7c1f0d4e-0000-4000-8000-000000000001',
};

const respond = (status: number, body: unknown) =>
  vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    );

const mailer = (fetchFn: typeof fetch) =>
  createResendMailer({ apiKey: 're_secret', from: 'Slobid <no-reply@slobid.si>', fetch: fetchFn });

describe('createResendMailer', () => {
  it('posts the email with the outbox id as idempotency key', async () => {
    const fetchFn = respond(200, { id: '49a3999c-0ce1-4ea6-ab68-afcd6dc2e794' });
    await mailer(fetchFn).send(email);

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer re_secret',
      'Idempotency-Key': email.idempotencyKey,
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      from: 'Slobid <no-reply@slobid.si>',
      to: 'kupec@test.local',
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
  });

  it('fails permanently on errors a retry cannot fix, without leaking the key', async () => {
    const denied = respond(403, {
      statusCode: 403,
      name: 'validation_error',
      message: 'The slobid.si domain is not verified.',
    });
    const err = await mailer(denied)
      .send(email)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PermanentEmailError);
    expect(String(err)).toContain(
      'Resend 403 validation_error: The slobid.si domain is not verified.',
    );
    expect(String(err)).not.toContain('re_secret');

    const changed = respond(409, { name: 'invalid_idempotent_request', message: 'modified' });
    await expect(mailer(changed).send(email)).rejects.toBeInstanceOf(PermanentEmailError);
  });

  it('leaves rate limits, in-flight duplicates and server errors to the outbox retry', async () => {
    for (const [status, name] of [
      [429, 'rate_limit_exceeded'],
      [409, 'concurrent_idempotent_requests'],
      [500, 'application_error'],
    ] as const) {
      const err = await mailer(respond(status, { name, message: 'x' }))
        .send(email)
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err).not.toBeInstanceOf(PermanentEmailError);
      expect(String(err)).toContain(`Resend ${String(status)} ${name}`);
    }
    // A body that is not JSON is still reported.
    const err = await mailer(respond(502, '<html>Bad gateway</html>'))
      .send(email)
      .catch((e: unknown) => e);
    expect(String(err)).toContain('Resend 502: <html>Bad gateway</html>');
  });
});
