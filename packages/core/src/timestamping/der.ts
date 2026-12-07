/**
 * Minimal DER (ASN.1) reader/writer: just enough for RFC 3161 time-stamp requests, responses
 * and the CMS SignedData they carry. Single-byte tags only (every tag we touch is < 31);
 * indefinite lengths are rejected because DER forbids them.
 */

export const TAG = {
  BOOLEAN: 0x01,
  INTEGER: 0x02,
  BIT_STRING: 0x03,
  OCTET_STRING: 0x04,
  NULL: 0x05,
  OID: 0x06,
  UTF8_STRING: 0x0c,
  SEQUENCE: 0x30,
  SET: 0x31,
  GENERALIZED_TIME: 0x18,
  /** [n] constructed, context-specific (EXPLICIT tagging, or IMPLICIT of a constructed type). */
  context: (n: number) => 0xa0 | n,
} as const;

export interface DerNode {
  tag: number;
  /** The whole TLV encoding. */
  bytes: Uint8Array;
  /** The value (V) only. */
  content: Uint8Array;
}

export class DerError extends Error {}

function byte(buf: Uint8Array, i: number): number {
  const b = buf[i];
  if (b === undefined) throw new DerError('truncated DER');
  return b;
}

/** The i-th element, or a DerError: malformed input must never pass silently. */
export function nth(nodes: readonly DerNode[], i: number, what = 'element'): DerNode {
  const node = nodes[i];
  if (!node) throw new DerError(`${what}: missing ASN.1 element`);
  return node;
}

/** Reads one TLV at `offset`; returns it and the offset right after it. */
export function readNode(buf: Uint8Array, offset = 0): { node: DerNode; next: number } {
  if (offset + 2 > buf.length) throw new DerError('truncated DER');
  const tag = byte(buf, offset);
  if ((tag & 0x1f) === 0x1f) throw new DerError('multi-byte DER tags are not supported');
  let length = byte(buf, offset + 1);
  let pos = offset + 2;
  if (length === 0x80) throw new DerError('indefinite length is not DER');
  if (length > 0x80) {
    const count = length & 0x7f;
    if (count > 4 || pos + count > buf.length) throw new DerError('invalid DER length');
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + byte(buf, pos + i);
    pos += count;
  }
  const end = pos + length;
  if (end > buf.length) throw new DerError('truncated DER');
  return {
    node: { tag, bytes: buf.subarray(offset, end), content: buf.subarray(pos, end) },
    next: end,
  };
}

/** Parses a buffer that must hold exactly one TLV. */
export function parseDer(buf: Uint8Array): DerNode {
  const { node, next } = readNode(buf);
  if (next !== buf.length) throw new DerError('trailing bytes after DER value');
  return node;
}

/** The TLVs inside a constructed node. */
export function children(node: DerNode): DerNode[] {
  const out: DerNode[] = [];
  let pos = 0;
  while (pos < node.content.length) {
    const { node: child, next } = readNode(node.content, pos);
    out.push(child);
    pos = next;
  }
  return out;
}

export function expectTag(node: DerNode | undefined, tag: number, what: string): DerNode {
  if (node?.tag !== tag) throw new DerError(`${what}: unexpected ASN.1 structure`);
  return node;
}

export function decodeInteger(node: DerNode): bigint {
  expectTag(node, TAG.INTEGER, 'INTEGER');
  const c = node.content;
  if (c.length === 0) throw new DerError('empty INTEGER');
  let v = 0n;
  for (const b of c) v = (v << 8n) | BigInt(b);
  // Two's complement: negative when the high bit is set.
  if (byte(c, 0) & 0x80) v -= 1n << BigInt(c.length * 8);
  return v;
}

export function decodeOid(node: DerNode): string {
  expectTag(node, TAG.OID, 'OBJECT IDENTIFIER');
  const parts: number[] = [];
  let value = 0;
  for (const b of node.content) {
    value = value * 128 + (b & 0x7f);
    if (!(b & 0x80)) {
      if (parts.length === 0) {
        const first = value < 80 ? Math.floor(value / 40) : 2;
        parts.push(first, value - first * 40);
      } else {
        parts.push(value);
      }
      value = 0;
    }
  }
  return parts.join('.');
}

/** GeneralizedTime "YYYYMMDDHHMMSS[.fff…]Z" (RFC 3161 requires UTC); sub-ms digits are dropped. */
export function decodeGeneralizedTime(node: DerNode): Date {
  expectTag(node, TAG.GENERALIZED_TIME, 'GeneralizedTime');
  const s = new TextDecoder().decode(node.content);
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:[.,](\d+))?Z$/.exec(s);
  if (!m) throw new DerError(`invalid GeneralizedTime "${s}"`);
  const n = (i: number) => Number(m[i]);
  const ms = m[7] ? Number(m[7].slice(0, 3).padEnd(3, '0')) : 0;
  return new Date(Date.UTC(n(1), n(2) - 1, n(3), n(4), n(5), n(6), ms));
}

// --- encoding -------------------------------------------------------------------------------

function encodeLength(n: number): Uint8Array {
  if (n < 0x80) return Uint8Array.of(n);
  const bytes: number[] = [];
  for (let v = n; v > 0; v = Math.floor(v / 256)) bytes.unshift(v & 0xff);
  return Uint8Array.of(0x80 | bytes.length, ...bytes);
}

export function tlv(tag: number, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const length = parts.reduce((n, p) => n + p.length, 0);
  const header = Uint8Array.of(tag, ...encodeLength(length));
  const out = new Uint8Array(header.length + length);
  out.set(header);
  let pos = header.length;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

/** Non-negative INTEGER, minimal two's complement. */
export function encodeInteger(value: bigint): Uint8Array {
  if (value < 0n) throw new DerError('negative INTEGER not supported');
  const bytes: number[] = [];
  for (let v = value; v > 0n; v >>= 8n) bytes.unshift(Number(v & 0xffn));
  if ((bytes[0] ?? 0x80) & 0x80) bytes.unshift(0);
  return tlv(TAG.INTEGER, Uint8Array.from(bytes));
}

export function encodeOid(oid: string): Uint8Array {
  const [a = 0, b = 0, ...rest] = oid.split('.').map(Number);
  const bytes: number[] = [];
  for (const arc of [a * 40 + b, ...rest]) {
    const chunk: number[] = [arc & 0x7f];
    for (let v = Math.floor(arc / 128); v > 0; v = Math.floor(v / 128)) {
      chunk.unshift((v & 0x7f) | 0x80);
    }
    bytes.push(...chunk);
  }
  return tlv(TAG.OID, Uint8Array.from(bytes));
}

export const encodeNull = (): Uint8Array => Uint8Array.of(TAG.NULL, 0);
export const encodeBoolean = (v: boolean): Uint8Array =>
  Uint8Array.of(TAG.BOOLEAN, 1, v ? 0xff : 0);
export const encodeOctetString = (v: Uint8Array): Uint8Array => tlv(TAG.OCTET_STRING, v);
export const encodeSequence = (...items: Uint8Array[]): Uint8Array<ArrayBuffer> =>
  tlv(TAG.SEQUENCE, ...items);
