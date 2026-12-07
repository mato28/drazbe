// Test-only RFC 3161 TSA: issues real, signed time-stamp tokens with the test keys, so the
// full verification path (signature, chain, imprint) runs in tests without network access.
import { createHash, createPrivateKey, sign, X509Certificate } from 'node:crypto';
import { type Clock } from '../clock';
import {
  children,
  encodeInteger,
  encodeOctetString,
  encodeOid,
  encodeSequence,
  parseDer,
  TAG,
  tlv,
} from '../timestamping/der';
import { type TimestampProvider, type TimestampResult } from '../timestamping/provider';
import { OID, parseCertificates, verifyTimeStampToken } from '../timestamping/rfc3161';
import { TEST_TSA_CERT_PEM, TEST_TSA_KEY_PEM, TEST_TSA_ROOT_PEM } from './test-tsa-keys';

const cert = new X509Certificate(TEST_TSA_CERT_PEM);
const key = createPrivateKey(TEST_TSA_KEY_PEM);
export const testTsaTrust = (): X509Certificate[] => parseCertificates(TEST_TSA_ROOT_PEM);

const generalizedTime = (d: Date) =>
  tlv(
    TAG.GENERALIZED_TIME,
    // 2030-01-02T08:00:00.000Z -> 20300102080000.000Z
    new TextEncoder().encode(d.toISOString().replace(/[-:T]/g, '')),
  );

const attribute = (oid: string, value: Uint8Array) =>
  encodeSequence(encodeOid(oid), tlv(TAG.SET, value));

export interface TestTokenOptions {
  genTime: Date;
  nonce?: bigint;
  serial?: bigint;
}

/** A DER TimeStampToken over `digest`, signed by the test TSA. */
export function issueTestToken(digest: Uint8Array, opts: TestTokenOptions): Uint8Array {
  const tstInfo = encodeSequence(
    encodeInteger(1n),
    encodeOid('1.3.6.1.4.1.99999.1'),
    encodeSequence(encodeSequence(encodeOid(OID.sha256)), encodeOctetString(digest)),
    encodeInteger(opts.serial ?? 1n),
    generalizedTime(opts.genTime),
    ...(opts.nonce !== undefined ? [encodeInteger(opts.nonce)] : []),
  );
  const essCertIdV2 = encodeSequence(
    encodeOctetString(createHash('sha256').update(cert.raw).digest()), // hashAlgorithm: DEFAULT sha256
  );
  // DER SET OF: elements sorted by their encoding.
  const attrs = [
    attribute(OID.contentType, encodeOid(OID.tstInfo)),
    attribute(OID.messageDigest, encodeOctetString(createHash('sha256').update(tstInfo).digest())),
    attribute(OID.signingCertificateV2, encodeSequence(encodeSequence(essCertIdV2))),
  ].sort((a, b) => Buffer.compare(a, b));
  const signature = sign('sha256', tlv(TAG.SET, ...attrs), key);

  const tbs = children(children(parseDer(new Uint8Array(cert.raw)))[0]!);
  const issuer = tbs[3]!.bytes;
  const serial = tbs[1]!.bytes;
  const signerInfo = encodeSequence(
    encodeInteger(1n),
    encodeSequence(issuer, serial),
    encodeSequence(encodeOid(OID.sha256)),
    tlv(TAG.context(0), ...attrs),
    encodeSequence(encodeOid(OID.ecdsaWithSha256)),
    encodeOctetString(signature),
  );
  const signedData = encodeSequence(
    encodeInteger(3n),
    tlv(TAG.SET, encodeSequence(encodeOid(OID.sha256))),
    encodeSequence(encodeOid(OID.tstInfo), tlv(TAG.context(0), encodeOctetString(tstInfo))),
    tlv(TAG.context(0), new Uint8Array(cert.raw)),
    tlv(TAG.SET, signerInfo),
  );
  return encodeSequence(encodeOid(OID.signedData), tlv(TAG.context(0), signedData));
}

/** In-process TSA on the test clock; set `failing` to simulate an outage. */
export class TestTimestampProvider implements TimestampProvider {
  readonly name = 'test-tsa';
  failing = false;
  /** Shifts genTime relative to the clock (e.g. negative = server clock ahead). */
  offsetMs = 0;
  calls = 0;
  private serial = 0n;

  constructor(private readonly clock: Clock) {}

  stamp(digest: Uint8Array): Promise<TimestampResult> {
    this.calls++;
    if (this.failing) return Promise.reject(new Error('test TSA is down'));
    const genTime = new Date(this.clock.now().getTime() + this.offsetMs);
    const token = issueTestToken(digest, { genTime, serial: ++this.serial });
    const check = verifyTimeStampToken(token, { digest, trustAnchors: testTsaTrust() });
    if (!check.info) throw new Error(check.problems.join('; '));
    return Promise.resolve({ token, info: check.info });
  }
}
