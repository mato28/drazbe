import 'server-only';
import {
  type Actor,
  type BidAttempt,
  recordRefusedBidAttempt,
  type RequestMeta,
  systemClock,
} from '@domik/core';
import { clientIp, enforceRateLimit } from './rate-limit';
import { serviceContext } from './services';

/** Origin of a bid request, stored with every bid attempt (court evidence). */
export function requestMeta(request: Request): RequestMeta {
  const ip = clientIp(request);
  return {
    ipAddress: ip === 'unknown' ? null : ip,
    userAgent: request.headers.get('user-agent'),
  };
}

/** Per-bidder bid rate limit. A refused (429) bid is still recorded as a bid attempt. */
export async function enforceBidRateLimit(
  actor: Actor,
  auctionId: string,
  attempt: BidAttempt,
  meta: RequestMeta,
): Promise<void> {
  const receivedAt = systemClock.now();
  try {
    enforceRateLimit('bid', `user:${actor.userId}`);
  } catch (e) {
    await recordRefusedBidAttempt(
      serviceContext(),
      actor,
      auctionId,
      attempt,
      { code: 'RATE_LIMITED', message: 'Preveč zahtev v kratkem času.' },
      meta,
      receivedAt,
    );
    throw e;
  }
}
