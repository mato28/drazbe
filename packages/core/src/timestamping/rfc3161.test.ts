import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { issueTestToken, testTsaTrust } from '../testing/test-tsa';
import { UNTRUSTED_ROOT_PEM } from '../testing/test-tsa-keys';
import {
  children,
  decodeInteger,
  decodeOid,
  encodeInteger,
  encodeOid,
  parseDer,
  readNode,
} from './der';
import {
  DIGICERT_RESPONSE_B64,
  DIGICERT_RESPONSE_GEN_TIME,
  DIGICERT_RESPONSE_NONCE,
  FREETSA_REJECTION_B64,
  HELLO_DIGEST_HEX,
} from './fixtures/responses';
import { NoopTimestampProvider, Rfc3161TimestampProvider, TimestampError } from './provider';
import {
  buildTimeStampRequest,
  OID,
  parseCertificates,
  parseTimeStampResponse,
  verifyTimeStampToken,
} from './rfc3161';
import { builtInTrustAnchors, FREETSA_ROOT_PEM } from './trust-anchors';

const digest = Buffer.from(HELLO_DIGEST_HEX, 'hex');
const digicertResponse = Buffer.from(DIGICERT_RESPONSE_B64.replace(/\s/g, ''), 'base64');
const digicertToken = () => {
  const r = parseTimeStampResponse(digicertResponse);
  if (!r.granted) throw new Error('fixture not granted');
  return r.token;
};
const flip = (bytes: Uint8Array, index: number) => {
  const copy = Uint8Array.from(bytes);
  copy[index]! ^= 0x01;
  return copy;
};

describe('DER', () => {
  it('round-trips OIDs and integers (incl. the high-bit padding byte)', () => {
    for (const oid of [OID.sha256, OID.signingCertificateV2, '2.999.3']) {
      expect(decodeOid(parseDer(encodeOid(oid)))).toBe(oid);
    }
    for (const n of [0n, 1n, 127n, 128n, 255n, 256n, 0xce3c2beea5979b32n]) {
      expect(decodeInteger(parseDer(encodeInteger(n)))).toBe(n);
    }
    expect([...encodeInteger(128n)]).toEqual([0x02, 0x02, 0x00, 0x80]);
  });

  it('rejects truncated input, indefinite lengths and trailing bytes', () => {
    expect(() => readNode(Uint8Array.of(0x30, 0x05, 0x01))).toThrow();
    expect(() => readNode(Uint8Array.of(0x30, 0x80, 0x00, 0x00))).toThrow(/indefinite/);
    expect(() => parseDer(Uint8Array.of(0x05, 0x00, 0x00))).toThrow(/trailing/);
  });
});

describe('RFC 3161 request', () => {
  it('encodes version 1, a SHA-256 imprint, the nonce and certReq', () => {
    const [version, imprint, nonce, certReq] = children(
      parseDer(buildTimeStampRequest(digest, 42n)),
    );
    expect(decodeInteger(version!)).toBe(1n);
    const [alg, hashed] = children(imprint!);
    expect(decodeOid(children(alg!)[0]!)).toBe(OID.sha256);
    expect(Buffer.from(hashed!.content).toString('hex')).toBe(HELLO_DIGEST_HEX);
    expect(decodeInteger(nonce!)).toBe(42n);
    expect([...certReq!.bytes]).toEqual([0x01, 0x01, 0xff]);
  });

  it('only accepts SHA-256 digests', () => {
    expect(() => buildTimeStampRequest(new Uint8Array(20), 1n)).toThrow();
  });
});

describe('RFC 3161 response / token verification', () => {
  it('verifies a real DigiCert token (RSA-4096, chain to Trusted Root G4)', () => {
    const check = verifyTimeStampToken(digicertToken(), {
      digest,
      nonce: DIGICERT_RESPONSE_NONCE,
      trustAnchors: builtInTrustAnchors(),
    });
    expect(check.problems).toEqual([]);
    expect(check.ok).toBe(true);
    expect(check.info?.genTime.toISOString()).toBe(DIGICERT_RESPONSE_GEN_TIME);
    expect(check.info?.tsaName).toContain('DigiCert');
  });

  it('parses a real rejection (FreeTSA)', () => {
    expect(parseTimeStampResponse(Buffer.from(FREETSA_REJECTION_B64, 'base64'))).toEqual({
      granted: false,
      status: 2,
      statusText: 'Error during serial number generation.',
    });
  });

  it('rejects a token for other data', () => {
    const other = createHash('sha256').update('hellO').digest();
    const check = verifyTimeStampToken(digicertToken(), {
      digest: other,
      trustAnchors: builtInTrustAnchors(),
    });
    expect(check.ok).toBe(false);
    expect(check.problems).toContain('token does not cover this data (imprint mismatch)');
  });

  it('rejects a replayed token (nonce mismatch)', () => {
    const check = verifyTimeStampToken(digicertToken(), {
      digest,
      nonce: 1n,
      trustAnchors: builtInTrustAnchors(),
    });
    expect(check.problems).toEqual(['nonce mismatch']);
  });

  it('rejects a TSA that does not chain to a trusted root', () => {
    const check = verifyTimeStampToken(digicertToken(), {
      digest,
      trustAnchors: parseCertificates(FREETSA_ROOT_PEM),
    });
    expect(check.problems).toEqual(['TSA certificate does not chain to a trusted root']);
  });

  it('detects a modified TSTInfo (e.g. a changed genTime) and a modified signature', () => {
    const token = digicertToken();
    // The genTime string sits inside the TSTInfo; change one digit of it.
    const at = Buffer.from(token).indexOf('20261207');
    expect(at).toBeGreaterThan(0);
    const changedTime = verifyTimeStampToken(flip(token, at + 7), {
      digest,
      trustAnchors: builtInTrustAnchors(),
    });
    expect(changedTime.problems).toContain('signed messageDigest does not match the TSTInfo');

    // The signature is the last element of the token.
    const changedSig = verifyTimeStampToken(flip(token, token.length - 10), {
      digest,
      trustAnchors: builtInTrustAnchors(),
    });
    expect(changedSig.problems).toContain(
      'signature does not verify with any certificate in the token',
    );
  });

  it('never throws on garbage', () => {
    const check = verifyTimeStampToken(Uint8Array.of(1, 2, 3), {
      digest,
      trustAnchors: builtInTrustAnchors(),
    });
    expect(check.ok).toBe(false);
    expect(check.problems[0]).toMatch(/^malformed time-stamp token/);
  });

  it('verifies tokens of the test TSA (EC P-256, ESS signing-certificate v2)', () => {
    const genTime = new Date('2030-01-02T08:00:00.123Z');
    const token = issueTestToken(digest, { genTime, nonce: 7n });
    const ok = verifyTimeStampToken(token, { digest, nonce: 7n, trustAnchors: testTsaTrust() });
    expect(ok.problems).toEqual([]);
    expect(ok.info?.genTime).toEqual(genTime);
    const untrusted = verifyTimeStampToken(token, {
      digest,
      trustAnchors: parseCertificates(UNTRUSTED_ROOT_PEM),
    });
    expect(untrusted.ok).toBe(false);
  });

  it('rejects a token whose signer certificate expired before genTime', () => {
    const token = issueTestToken(digest, { genTime: new Date('2090-01-01T00:00:00Z') });
    const check = verifyTimeStampToken(token, { digest, trustAnchors: testTsaTrust() });
    expect(check.problems).toContain('signer certificate not valid at genTime');
  });
});

describe('Rfc3161TimestampProvider', () => {
  const reply = (body: Uint8Array, status = 200) =>
    Promise.resolve(new Response(Buffer.from(body), { status }));
  const provider = (fetchImpl: typeof fetch, nonce = DIGICERT_RESPONSE_NONCE) =>
    new Rfc3161TimestampProvider({
      url: 'http://timestamp.example.test/tsr',
      trustAnchors: builtInTrustAnchors(),
      fetch: fetchImpl,
      nonce: () => nonce,
    });

  it('posts a timestamp-query and returns the verified token', async () => {
    const requests: RequestInit[] = [];
    const p = provider((_url, init) => {
      requests.push(init!);
      return reply(digicertResponse);
    });
    const result = await p.stamp(digest);
    expect(result.info.genTime.toISOString()).toBe(DIGICERT_RESPONSE_GEN_TIME);
    expect(p.name).toBe('timestamp.example.test');
    expect(requests[0]?.headers).toMatchObject({ 'Content-Type': 'application/timestamp-query' });
  });

  it('refuses a token answering another request (nonce)', async () => {
    await expect(provider(() => reply(digicertResponse), 5n).stamp(digest)).rejects.toThrow(
      /token rejected: nonce mismatch/,
    );
  });

  it('reports rejections, HTTP errors and network errors as TimestampError', async () => {
    const rejected = provider(() => reply(Buffer.from(FREETSA_REJECTION_B64, 'base64')));
    await expect(rejected.stamp(digest)).rejects.toThrow(/rejected the request \(status 2/);
    await expect(provider(() => reply(new Uint8Array(), 503)).stamp(digest)).rejects.toThrow(
      /HTTP 503/,
    );
    await expect(
      provider(() => Promise.reject(new Error('ECONNREFUSED'))).stamp(digest),
    ).rejects.toBeInstanceOf(TimestampError);
  });

  it('noop provider is disabled', async () => {
    expect(await new NoopTimestampProvider().stamp()).toBeNull();
  });
});
