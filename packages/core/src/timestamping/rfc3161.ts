/**
 * RFC 3161 time-stamp protocol: builds requests and verifies time-stamp tokens
 * (CMS SignedData over a TSTInfo, RFC 5652), using only node:crypto.
 *
 * Verification covers what makes a token evidence: the imprint is our digest, the CMS
 * signature is valid, the signed ESS signing-certificate attribute names the signer
 * (RFC 3161 §2.4.1, RFC 5816), the signer is a time-stamping certificate valid at genTime and
 * chains to a configured trust anchor. Revocation (CRL/OCSP) is NOT checked here; see
 * docs/legal-review.md.
 */
import {
  createHash,
  timingSafeEqual,
  verify as verifySignature,
  X509Certificate,
} from 'node:crypto';
import {
  children,
  decodeGeneralizedTime,
  decodeInteger,
  decodeOid,
  type DerNode,
  encodeBoolean,
  encodeInteger,
  encodeNull,
  encodeOctetString,
  encodeOid,
  encodeSequence,
  expectTag,
  nth,
  parseDer,
  TAG,
} from './der';

export const OID = {
  sha256: '2.16.840.1.101.3.4.2.1',
  sha384: '2.16.840.1.101.3.4.2.2',
  sha512: '2.16.840.1.101.3.4.2.3',
  signedData: '1.2.840.113549.1.7.2',
  tstInfo: '1.2.840.113549.1.9.16.1.4',
  contentType: '1.2.840.113549.1.9.3',
  messageDigest: '1.2.840.113549.1.9.4',
  rsaEncryption: '1.2.840.113549.1.1.1',
  sha256WithRsa: '1.2.840.113549.1.1.11',
  sha384WithRsa: '1.2.840.113549.1.1.12',
  sha512WithRsa: '1.2.840.113549.1.1.13',
  ecdsaWithSha256: '1.2.840.10045.4.3.2',
  ecdsaWithSha384: '1.2.840.10045.4.3.3',
  ecdsaWithSha512: '1.2.840.10045.4.3.4',
  timeStamping: '1.3.6.1.5.5.7.3.8',
  sha1: '1.3.14.3.2.26',
  signingCertificate: '1.2.840.113549.1.9.16.2.12',
  signingCertificateV2: '1.2.840.113549.1.9.16.2.47',
} as const;

const DIGEST_NAME: Record<string, string> = {
  [OID.sha256]: 'sha256',
  [OID.sha384]: 'sha384',
  [OID.sha512]: 'sha512',
};

/** Signature algorithm OID -> digest name; null = digest comes from the SignerInfo. */
const SIGNATURE_DIGEST: Record<string, string | null> = {
  [OID.rsaEncryption]: null,
  [OID.sha256WithRsa]: 'sha256',
  [OID.sha384WithRsa]: 'sha384',
  [OID.sha512WithRsa]: 'sha512',
  [OID.ecdsaWithSha256]: 'sha256',
  [OID.ecdsaWithSha384]: 'sha384',
  [OID.ecdsaWithSha512]: 'sha512',
};

/** DER TimeStampReq for a SHA-256 digest, asking the TSA to include its certificate. */
export function buildTimeStampRequest(digest: Uint8Array, nonce: bigint): Uint8Array<ArrayBuffer> {
  if (digest.length !== 32) throw new Error('expected a SHA-256 digest (32 bytes)');
  return encodeSequence(
    encodeInteger(1n),
    encodeSequence(encodeSequence(encodeOid(OID.sha256), encodeNull()), encodeOctetString(digest)),
    encodeInteger(nonce),
    encodeBoolean(true),
  );
}

export type TimeStampResponse =
  | { granted: true; token: Uint8Array }
  | { granted: false; status: number; statusText: string | null };

/** Parses a DER TimeStampResp; on success returns the token (a CMS ContentInfo). */
export function parseTimeStampResponse(bytes: Uint8Array): TimeStampResponse {
  const [statusInfo, token] = children(expectTag(parseDer(bytes), TAG.SEQUENCE, 'TimeStampResp'));
  const status = children(expectTag(statusInfo, TAG.SEQUENCE, 'PKIStatusInfo'));
  const code = Number(decodeInteger(nth(status, 0, 'PKIStatus')));
  const statusStrings = status[1];
  // 0 = granted, 1 = grantedWithMods; anything else is a rejection or "waiting".
  if ((code === 0 || code === 1) && token) return { granted: true, token: token.bytes };
  const statusText =
    statusStrings?.tag === TAG.SEQUENCE
      ? children(statusStrings)
          .map((s) => new TextDecoder().decode(s.content))
          .join('; ')
      : null;
  return { granted: false, status: code, statusText };
}

export interface TimestampTokenInfo {
  /** Time asserted by the TSA. */
  genTime: Date;
  /** TSA serial number of this token, hex. */
  serialNumber: string;
  policy: string;
  nonce: bigint | null;
  /** Subject of the TSA signing certificate. */
  tsaName: string;
}

export interface TimestampCheck {
  ok: boolean;
  /** Present whenever the token could be parsed, even if a check failed. */
  info: TimestampTokenInfo | null;
  problems: string[];
}

export interface VerifyTokenOptions {
  /** The SHA-256 digest the token must cover. */
  digest: Uint8Array;
  /** Root (or intermediate) certificates of trusted TSAs. */
  trustAnchors: readonly X509Certificate[];
  /** When set, the token must echo this nonce (fresh responses only). */
  nonce?: bigint;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && timingSafeEqual(a, b);

// LEGAL-REVIEW: qualified TSA, revocation checking and long-term validity of bid time-stamps — see docs/legal-review.md
/** Verifies an RFC 3161 time-stamp token. Never throws: malformed input is a problem. */
export function verifyTimeStampToken(token: Uint8Array, opts: VerifyTokenOptions): TimestampCheck {
  try {
    return checkToken(token, opts);
  } catch (e) {
    return {
      ok: false,
      info: null,
      problems: [`malformed time-stamp token: ${e instanceof Error ? e.message : String(e)}`],
    };
  }
}

function checkToken(token: Uint8Array, opts: VerifyTokenOptions): TimestampCheck {
  const problems: string[] = [];

  // ContentInfo { contentType = signedData, [0] EXPLICIT SignedData }
  const contentInfo = children(expectTag(parseDer(token), TAG.SEQUENCE, 'ContentInfo'));
  const wrapped = contentInfo[1];
  if (decodeOid(nth(contentInfo, 0)) !== OID.signedData) throw new Error('not a CMS SignedData');
  const signedData = expectTag(
    children(expectTag(wrapped, TAG.context(0), 'ContentInfo.content'))[0],
    TAG.SEQUENCE,
    'SignedData',
  );
  const sd = children(signedData);
  // version, digestAlgorithms, encapContentInfo, [0] certificates?, [1] crls?, signerInfos
  const encap = children(expectTag(sd[2], TAG.SEQUENCE, 'EncapsulatedContentInfo'));
  if (decodeOid(nth(encap, 0)) !== OID.tstInfo) throw new Error('content is not a TSTInfo');
  const eContent = expectTag(
    children(expectTag(encap[1], TAG.context(0), 'eContent'))[0],
    TAG.OCTET_STRING,
    'eContent',
  ).content;
  const certs = sd
    .filter((n) => n.tag === TAG.context(0))
    .flatMap(children)
    .filter((n) => n.tag === TAG.SEQUENCE)
    .map((n) => new X509Certificate(Buffer.from(n.bytes)));
  const signerInfos = children(expectTag(sd.at(-1), TAG.SET, 'SignerInfos'));
  if (signerInfos.length !== 1) throw new Error('expected exactly one SignerInfo');

  // TSTInfo
  const tst = children(expectTag(parseDer(eContent), TAG.SEQUENCE, 'TSTInfo'));
  const policy = decodeOid(nth(tst, 1, 'policy'));
  const [imprintAlg, imprintValue] = children(expectTag(tst[2], TAG.SEQUENCE, 'MessageImprint'));
  const serialNumber = decodeInteger(nth(tst, 3, 'serialNumber')).toString(16);
  const genTime = decodeGeneralizedTime(nth(tst, 4, 'genTime'));
  const nonceNode = tst.slice(5).find((n) => n.tag === TAG.INTEGER);
  const nonce = nonceNode ? decodeInteger(nonceNode) : null;

  if (
    decodeOid(nth(children(expectTag(imprintAlg, TAG.SEQUENCE, 'hashAlgorithm')), 0)) !== OID.sha256
  ) {
    problems.push('imprint is not SHA-256');
  }
  if (!sameBytes(expectTag(imprintValue, TAG.OCTET_STRING, 'hashedMessage').content, opts.digest)) {
    problems.push('token does not cover this data (imprint mismatch)');
  }
  if (opts.nonce !== undefined && nonce !== opts.nonce) problems.push('nonce mismatch');

  // SignerInfo: version, sid, digestAlgorithm, [0] signedAttrs, signatureAlgorithm, signature
  const si = children(nth(signerInfos, 0));
  const digestName = DIGEST_NAME[decodeOid(nth(children(nth(si, 2, 'digestAlgorithm')), 0))];
  const signedAttrs = expectTag(si[3], TAG.context(0), 'signedAttrs (required for TSTInfo)');
  const sigAlg = decodeOid(nth(children(expectTag(si[4], TAG.SEQUENCE, 'signatureAlgorithm')), 0));
  const signature = expectTag(si[5], TAG.OCTET_STRING, 'signature').content;
  if (!digestName) throw new Error('unsupported digest algorithm');

  const attrs = new Map<string, DerNode>(
    children(signedAttrs).map((a) => {
      const parts = children(a);
      return [decodeOid(nth(parts, 0)), nth(children(nth(parts, 1)), 0)] as const;
    }),
  );
  const contentType = attrs.get(OID.contentType);
  if (!contentType || decodeOid(contentType) !== OID.tstInfo) {
    problems.push('signed contentType attribute is not TSTInfo');
  }
  const messageDigest = attrs.get(OID.messageDigest);
  const contentDigest = createHash(digestName).update(eContent).digest();
  if (!messageDigest || !sameBytes(messageDigest.content, contentDigest)) {
    problems.push('signed messageDigest does not match the TSTInfo');
  }

  // The signature covers the DER of signedAttrs re-tagged as SET OF (RFC 5652 §5.4).
  const signedBytes = Buffer.from(signedAttrs.bytes);
  signedBytes[0] = TAG.SET;
  if (!(sigAlg in SIGNATURE_DIGEST)) {
    problems.push(`unsupported signature algorithm ${sigAlg}`);
  }
  const sigDigest = SIGNATURE_DIGEST[sigAlg] ?? digestName;
  const signer = certs.find((c) => {
    try {
      return verifySignature(sigDigest, signedBytes, c.publicKey, signature);
    } catch {
      return false;
    }
  });
  if (!signer) {
    problems.push('signature does not verify with any certificate in the token');
  } else {
    // keyUsage (the EKU list) is undefined at runtime when the extension is absent.
    const eku: unknown = signer.keyUsage;
    if (!Array.isArray(eku) || !eku.includes(OID.timeStamping)) {
      problems.push('signer certificate is not a time-stamping certificate');
    }
    if (!validAt(signer, genTime)) problems.push('signer certificate not valid at genTime');
    const essProblem = checkSigningCertificate(attrs, signer);
    if (essProblem) problems.push(essProblem);
    const chainProblem = chainToAnchor(signer, certs, opts.trustAnchors, genTime);
    if (chainProblem) problems.push(chainProblem);
  }

  return {
    ok: problems.length === 0,
    info: {
      genTime,
      serialNumber,
      policy,
      nonce,
      tsaName: signer ? signer.subject.replace(/\n/g, ', ') : 'unknown',
    },
    problems,
  };
}

/**
 * The signed ESS attribute must identify the signer certificate by hash; otherwise a
 * different certificate with the same key could be substituted.
 */
function checkSigningCertificate(
  attrs: Map<string, DerNode>,
  signer: X509Certificate,
): string | null {
  const v2 = attrs.get(OID.signingCertificateV2);
  const v1 = attrs.get(OID.signingCertificate);
  const attr = v2 ?? v1;
  if (!attr) return 'missing ESS signing-certificate attribute';
  const firstId = children(expectTag(children(attr)[0], TAG.SEQUENCE, 'ESS certs'))[0];
  const parts = children(expectTag(firstId, TAG.SEQUENCE, 'ESSCertID'));
  let hashName = 'sha1';
  let hashNode = parts[0];
  if (v2) {
    hashName = 'sha256'; // DEFAULT when the AlgorithmIdentifier is omitted
    if (parts[0]?.tag === TAG.SEQUENCE) {
      const name = DIGEST_NAME[decodeOid(nth(children(parts[0]), 0))];
      if (!name) return 'unsupported ESS certificate hash algorithm';
      hashName = name;
      hashNode = parts[1];
    }
  }
  const expected = createHash(hashName).update(signer.raw).digest();
  return sameBytes(expectTag(hashNode, TAG.OCTET_STRING, 'certHash').content, expected)
    ? null
    : 'ESS signing-certificate does not match the signer certificate';
}

const validAt = (c: X509Certificate, at: Date) =>
  new Date(c.validFrom).getTime() <= at.getTime() && at.getTime() <= new Date(c.validTo).getTime();

const issuedBy = (child: X509Certificate, issuer: X509Certificate) => {
  try {
    return child.checkIssued(issuer) && child.verify(issuer.publicKey);
  } catch {
    return false;
  }
};

/** Walks issuer links (token certificates first, then anchors); null when trusted. */
function chainToAnchor(
  leaf: X509Certificate,
  pool: readonly X509Certificate[],
  anchors: readonly X509Certificate[],
  at: Date,
): string | null {
  let current = leaf;
  for (let depth = 0; depth < 8; depth++) {
    if (anchors.some((a) => a.fingerprint256 === current.fingerprint256)) return null;
    const anchor = anchors.find((a) => issuedBy(current, a));
    if (anchor) return validAt(anchor, at) ? null : 'trust anchor not valid at genTime';
    const next = pool.find(
      (c) => c.fingerprint256 !== current.fingerprint256 && issuedBy(current, c),
    );
    if (!next) return 'TSA certificate does not chain to a trusted root';
    if (!validAt(next, at)) return 'intermediate certificate not valid at genTime';
    current = next;
  }
  return 'certificate chain too long';
}

/** Splits PEM text (one or more certificates) into certificates. */
export function parseCertificates(pem: string): X509Certificate[] {
  return (pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? []).map(
    (c) => new X509Certificate(c),
  );
}
