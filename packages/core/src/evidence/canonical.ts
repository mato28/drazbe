import { createHash } from 'node:crypto';

/** A value that has exactly one canonical JSON form. Money and other big numbers are strings. */
export type CanonicalValue =
  | string
  | number
  | boolean
  | null
  | readonly CanonicalValue[]
  | { readonly [key: string]: CanonicalValue };

/**
 * Canonical JSON (see docs/evidence-format.md): object keys sorted by UTF-16 code units (plain
 * ASCII keys here, so simple byte order), no whitespace, strings escaped as by JSON.stringify
 * (non-ASCII characters such as "ž" are written as UTF-8, not \u-escaped), integers only.
 * Equivalent to Python `json.dumps(v, sort_keys=True, separators=(',', ':'), ensure_ascii=False)`.
 */
export function canonicalJson(value: CanonicalValue): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error(`not a safe integer: ${String(value)}`);
    return String(value);
  }
  if (Array.isArray(value))
    return `[${value.map((v: CanonicalValue) => canonicalJson(v)).join(',')}]`;
  const obj = value as Readonly<Record<string, CanonicalValue>>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k] ?? null)}`).join(',')}}`;
}

export const sha256Hex = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');
