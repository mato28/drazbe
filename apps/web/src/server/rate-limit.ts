import 'server-only';
import { apiFailure } from './api';
import { TokenBucketLimiter } from './token-bucket';

/**
 * Per-client request limits for the live-auction and lookup endpoints. A person clicking never reaches them;
 * a script polling or firing requests in a loop does. They do not decide who wins (the engine
 * does), they cap how hard one client can hit the server.
 */
const LIMITERS = {
  /** Bids, price acceptances and pre-emption matches, per bidder (one shared budget). */
  // LEGAL-REVIEW: a rate-limited (refused) bid in the final seconds could be contested — see docs/legal-review.md
  bid: new TokenBucketLimiter({ capacity: 5, refillPerSec: 0.5 }),
  /** Live-state reads, per signed-in user or per IP. The live page itself uses the stream. */
  live: new TokenBucketLimiter({ capacity: 10, refillPerSec: 1 }),
  /** Public list counts ("Prikaži N dražb" while filtering), per IP. */
  publicList: new TokenBucketLimiter({ capacity: 30, refillPerSec: 2 }),
  /** VIES tax-number lookups, per user (VIES itself throttles busy clients). */
  vatLookup: new TokenBucketLimiter({ capacity: 10, refillPerSec: 0.2 }),
  /** Public contact forms (trustee access requests), per IP: a few, then one per 10 minutes. */
  contactForm: new TokenBucketLimiter({ capacity: 3, refillPerSec: 1 / 600 }),
} as const;

export type RateLimitName = keyof typeof LIMITERS;

/** Throws a 429 (handled by `handle` / `handlePublic`) when `key` is over the `name` limit. */
export function enforceRateLimit(name: RateLimitName, key: string): void {
  const result = LIMITERS[name].take(key);
  if (result.ok) return;
  // Repeated hits are the signal worth looking at (scripts); there is no PII beyond the key.
  console.warn(`[rate-limit] ${name} limit hit by ${key}`);
  throw apiFailure(
    429,
    'RATE_LIMITED',
    `Preveč zahtev v kratkem času. Poskusite znova čez ${String(result.retryAfterSec)} s.`,
    undefined,
    { 'Retry-After': String(result.retryAfterSec) },
  );
}

/**
 * Client IP for anonymous limits. The app runs behind a reverse proxy (Traefik), which sets
 * X-Forwarded-For; the web container is not reachable directly, so the header can be trusted.
 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}
