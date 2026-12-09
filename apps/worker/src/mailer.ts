import { type Mailer, PermanentEmailError } from '@domik/core';
import { type WorkerConfig } from '@domik/shared/config';
import nodemailer from 'nodemailer';

export type ClosableMailer = Mailer & { close: () => void };

/** The mailer chosen by EMAIL_PROVIDER. */
export function createMailer(config: WorkerConfig): ClosableMailer {
  if (config.EMAIL_PROVIDER === 'resend') {
    if (!config.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set'); // config checks it
    return createResendMailer({ apiKey: config.RESEND_API_KEY, from: config.MAIL_FROM });
  }
  return createSmtpMailer(config);
}

export function createSmtpMailer(config: WorkerConfig): ClosableMailer {
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_SECURE,
    ...(config.SMTP_USER
      ? { auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD ?? '' } }
      : {}),
  });
  return {
    async send(email) {
      await transport.sendMail({
        from: config.MAIL_FROM,
        to: email.to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });
    },
    close: () => {
      transport.close();
    },
  };
}

const RESEND_URL = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 15_000;

/**
 * Statuses that a retry cannot fix: invalid request (400, 422), bad or restricted API key
 * (401, 403, including an unverified sender domain), and 409 `invalid_idempotent_request`
 * (same key, different body). 429 (rate limit, quota), 409 `concurrent_idempotent_requests`
 * and 5xx are retried by the outbox.
 */
function isPermanent(status: number, errorName: string | undefined): boolean {
  if (status === 409) return errorName === 'invalid_idempotent_request';
  return status === 400 || status === 401 || status === 403 || status === 422;
}

/** `{ name, message }` from a Resend error body, if it has that shape. */
function parseError(body: string): { name?: string; message?: string } {
  try {
    const v = JSON.parse(body) as unknown;
    if (typeof v !== 'object' || v === null) return {};
    const o = v as Record<string, unknown>;
    return {
      ...(typeof o.name === 'string' ? { name: o.name } : {}),
      ...(typeof o.message === 'string' ? { message: o.message } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * Resend HTTP API. The outbox message id is sent as `Idempotency-Key`, so an email whose
 * response was lost (timeout, crash before markSent) is not delivered twice when retried
 * (Resend keeps keys for 24 hours).
 */
export function createResendMailer(opts: {
  apiKey: string;
  from: string;
  fetch?: typeof fetch;
}): ClosableMailer {
  const doFetch = opts.fetch ?? fetch;
  return {
    async send(email) {
      const res = await doFetch(RESEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opts.apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': email.idempotencyKey,
        },
        body: JSON.stringify({
          from: opts.from,
          to: email.to,
          subject: email.subject,
          html: email.html,
          text: email.text,
        }),
        signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
      });
      if (res.ok) return;
      const body = await res.text().catch(() => '');
      const err = parseError(body);
      // Recorded in notifications_outbox.last_error: status + Resend's reason, never the key.
      const detail = `Resend ${String(res.status)}${err.name ? ` ${err.name}` : ''}: ${
        err.message ?? body.slice(0, 300)
      }`;
      throw isPermanent(res.status, err.name) ? new PermanentEmailError(detail) : new Error(detail);
    },
    close: () => undefined,
  };
}
