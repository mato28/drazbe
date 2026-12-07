import { randomBytes, type X509Certificate } from 'node:crypto';
import {
  buildTimeStampRequest,
  parseTimeStampResponse,
  type TimestampTokenInfo,
  verifyTimeStampToken,
} from './rfc3161';

export interface TimestampResult {
  /** DER-encoded RFC 3161 TimeStampToken (CMS ContentInfo). */
  token: Uint8Array;
  info: TimestampTokenInfo;
}

/**
 * Trusted time-stamping port (TSA). Implementations: NoopTimestampProvider (disabled),
 * Rfc3161TimestampProvider (any RFC 3161 TSA: FreeTSA/DigiCert in development, a qualified
 * EU TSA such as SI-TSA in production).
 */
export interface TimestampProvider {
  readonly name: string;
  /** Time-stamps a SHA-256 digest; null when time-stamping is disabled. Throws on failure. */
  stamp(digest: Uint8Array): Promise<TimestampResult | null>;
}

export class TimestampError extends Error {}

export class NoopTimestampProvider implements TimestampProvider {
  readonly name = 'none';
  stamp(): Promise<null> {
    return Promise.resolve(null);
  }
}

export interface Rfc3161Options {
  url: string;
  trustAnchors: readonly X509Certificate[];
  timeoutMs?: number;
  /** Extra request headers, e.g. Authorization for TSAs that require an account. */
  headers?: Record<string, string>;
  fetch?: typeof fetch;
  /** Nonce generator (tests); default: 64 random bits. */
  nonce?: () => bigint;
}

/**
 * Talks RFC 3161 over HTTP. A token is returned only after it fully verifies (imprint, nonce,
 * signature, TSA certificate chain), so a misbehaving TSA can never store a bad token.
 */
export class Rfc3161TimestampProvider implements TimestampProvider {
  readonly name: string;

  constructor(private readonly opts: Rfc3161Options) {
    this.name = new URL(opts.url).host;
  }

  async stamp(digest: Uint8Array): Promise<TimestampResult> {
    const nonce = this.opts.nonce?.() ?? BigInt(`0x${randomBytes(8).toString('hex')}`);
    const fetchImpl = this.opts.fetch ?? fetch;
    let res: Response;
    try {
      res = await fetchImpl(this.opts.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/timestamp-query',
          Accept: 'application/timestamp-reply',
          ...this.opts.headers,
        },
        body: buildTimeStampRequest(digest, nonce),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000),
      });
    } catch (e) {
      throw new TimestampError(
        `TSA ${this.name} unreachable: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    if (!res.ok) throw new TimestampError(`TSA ${this.name} answered HTTP ${String(res.status)}`);

    let response;
    try {
      response = parseTimeStampResponse(new Uint8Array(await res.arrayBuffer()));
    } catch (e) {
      throw new TimestampError(
        `TSA ${this.name} sent an invalid response: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    if (!response.granted) {
      throw new TimestampError(
        `TSA ${this.name} rejected the request (status ${String(response.status)}${response.statusText ? `: ${response.statusText}` : ''})`,
      );
    }
    const check = verifyTimeStampToken(response.token, {
      digest,
      nonce,
      trustAnchors: this.opts.trustAnchors,
    });
    if (!check.ok || !check.info) {
      throw new TimestampError(`TSA ${this.name} token rejected: ${check.problems.join('; ')}`);
    }
    return { token: response.token, info: check.info };
  }
}
