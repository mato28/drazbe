import type { AuctionPatch, AuctionRow, Repositories } from '@domik/db';
import { canonicalJson, sha256Hex } from '../evidence/canonical';
import { MIN_CONTINUATION_SEC } from '../bidding/rules';

/**
 * The rules of an auction as frozen when it starts (court evidence, docs/evidence-format.md).
 * Stored as canonical JSON text; every version 2 bid hash commits to its sha256, so the price
 * schedule and bid rules in force can be proven and each bid re-checked against them.
 */
// A type alias (not an interface) so it is assignable to CanonicalValue.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type FrozenRules = {
  v: 1;
  auctionId: string;
  number: number;
  type: AuctionRow['type'];
  startsAt: string;
  /** Scheduled end (ascending: before any extension; descending: after the floor level). */
  endsAt: string | null;
  startingPriceCents: string;
  bidIncrementCents: string | null;
  priceDecrementCents: string | null;
  floorPriceCents: string | null;
  stepDurationSec: number | null;
  extensionWindowSec: number;
  extensionSec: number;
  /** Minimum ascending continuation after a descending accept (engine constant at freeze time). */
  continuationMinSec: number;
  switchToAscendingOnAccept: boolean;
  preemptionEnabled: boolean;
  preemptionWindowSec: number;
  depositCents: string;
};

const str = (v: bigint | null): string | null => (v === null ? null : v.toString());

export function rulesOf(a: AuctionRow): FrozenRules {
  return {
    v: 1,
    auctionId: a.id,
    number: a.number,
    type: a.type,
    startsAt: a.startsAt.toISOString(),
    endsAt: a.endsAt?.toISOString() ?? null,
    startingPriceCents: a.startingPriceCents.toString(),
    bidIncrementCents: str(a.bidIncrementCents),
    priceDecrementCents: str(a.priceDecrementCents),
    floorPriceCents: str(a.floorPriceCents),
    stepDurationSec: a.stepDurationSec,
    extensionWindowSec: a.extensionWindowSec,
    extensionSec: a.extensionSec,
    continuationMinSec: MIN_CONTINUATION_SEC,
    switchToAscendingOnAccept: a.switchToAscendingOnAccept,
    preemptionEnabled: a.preemptionEnabled,
    preemptionWindowSec: a.preemptionWindowSec,
    depositCents: a.depositCents.toString(),
  };
}

/** Patch that freezes the rules (none if they are frozen already). */
export function freezeRulesPatch(a: AuctionRow): Pick<AuctionPatch, 'rulesSnapshot' | 'rulesHash'> {
  if (a.rulesHash !== null) return {};
  const text = canonicalJson(rulesOf(a));
  return { rulesSnapshot: text, rulesHash: sha256Hex(text) };
}

/** Parses a stored snapshot; null if it is missing or not a known format. */
export function parseFrozenRules(text: string | null): FrozenRules | null {
  if (!text) return null;
  try {
    const r = JSON.parse(text) as Partial<FrozenRules>;
    return r.v === 1 ? (r as FrozenRules) : null;
  } catch {
    return null;
  }
}

/**
 * Hash of the auction's frozen rules, freezing them now if the auction started before rule
 * freezing existed (normally they are frozen when the auction goes LIVE). Inside the bid
 * transaction that holds the auction row lock.
 */
export async function ensureRulesFrozen(
  tx: Repositories,
  a: AuctionRow,
  now: Date,
): Promise<string> {
  if (a.rulesHash !== null) return a.rulesHash;
  const patch = freezeRulesPatch(a);
  await tx.auctions.update(a.id, patch);
  await tx.auditLog.append({
    actorId: null,
    entity: 'auction',
    entityId: a.id,
    action: 'auction.rules_frozen',
    after: { rulesHash: patch.rulesHash },
    at: now,
  });
  if (!patch.rulesHash) throw new Error('rules were not frozen');
  return patch.rulesHash;
}
