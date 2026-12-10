import { type FrozenRules } from '../auctions/frozen-rules';
import { type ChainBid, type ChainProblem } from './hash';
import { extendedEndsAt } from './rules';

/**
 * Replays an auction's bid log against its FROZEN rules (court evidence): every bid must have
 * been allowed at its server time — the first bid at least the starting price, then at least
 * the previous price + increment, never outbidding oneself, before the (possibly extended) end;
 * an acceptance exactly at the descending price due at that time; a pre-emption match equal to
 * the highest bid. Uses only the snapshot, never the auction row, so later changes to the row
 * cannot make a bid look valid.
 */
export function checkBidsAgainstRules(
  rules: FrozenRules,
  bids: readonly Pick<ChainBid, 'seq' | 'kind' | 'amountCents' | 'serverTime' | 'registrationId'>[],
): ChainProblem[] {
  const problems: ChainProblem[] = [];
  const startsAt = Date.parse(rules.startsAt);
  const starting = BigInt(rules.startingPriceCents);
  const increment = rules.bidIncrementCents === null ? null : BigInt(rules.bidIncrementCents);
  let endsAt = rules.endsAt === null ? null : new Date(rules.endsAt);
  let price: bigint | null = null;
  let leader: string | null = null;
  let ascending = rules.type === 'ASCENDING';
  let accepted = false;
  let mainPhaseOver = false;

  for (const b of [...bids].sort((x, y) => x.seq - y.seq)) {
    const t = b.serverTime.getTime();
    const fail = (problem: string) => problems.push({ seq: b.seq, problem });
    if (t < startsAt) fail('bid before the auction start');

    if (b.kind === 'BID') {
      if (mainPhaseOver || !ascending) {
        fail('bid while ascending bidding was not open');
      } else {
        if (endsAt === null || t >= endsAt.getTime()) fail('bid after the end of the auction');
        const min = price === null ? starting : increment === null ? null : price + increment;
        if (min === null) fail('bid increment missing in the rules');
        else if (b.amountCents < min) fail(`bid below the minimum ${min.toString()}`);
        if (leader !== null && leader === b.registrationId) fail('bidder outbid their own bid');
        if (endsAt !== null) {
          endsAt = extendedEndsAt(
            endsAt,
            b.serverTime,
            rules.extensionWindowSec,
            rules.extensionSec,
          );
        }
      }
      price = b.amountCents;
      leader = b.registrationId;
    } else if (b.kind === 'ACCEPT') {
      const due = descendingPriceAt(rules, t);
      if (rules.type !== 'DESCENDING' || accepted || mainPhaseOver) {
        fail('acceptance not allowed here');
      } else if (due === null) {
        fail('acceptance after the floor level expired');
      } else if (b.amountCents !== due) {
        fail(`accepted ${b.amountCents.toString()}, but the price due was ${due.toString()}`);
      }
      accepted = true;
      price = b.amountCents;
      leader = b.registrationId;
      if (rules.switchToAscendingOnAccept) {
        ascending = true;
        endsAt = new Date(t + Math.max(rules.extensionSec, rules.continuationMinSec) * 1000);
      } else {
        mainPhaseOver = true;
      }
    } else {
      // PREEMPTION_MATCH: after the main phase, equal to the highest bid.
      if (!rules.preemptionEnabled) fail('pre-emption match without pre-emption in the rules');
      if (price === null || b.amountCents !== price)
        fail('pre-emption match is not the highest bid');
      mainPhaseOver = true;
      leader = b.registrationId;
    }
  }
  return problems;
}

/** Descending price due at server time `t` per the frozen rules; null once the floor expired. */
export function descendingPriceAt(rules: FrozenRules, t: number): bigint | null {
  if (
    rules.type !== 'DESCENDING' ||
    rules.priceDecrementCents === null ||
    rules.floorPriceCents === null ||
    rules.stepDurationSec === null
  ) {
    return null;
  }
  const start = BigInt(rules.startingPriceCents);
  const dec = BigInt(rules.priceDecrementCents);
  const floor = BigInt(rules.floorPriceCents);
  const stepMs = rules.stepDurationSec * 1000;
  // ceil((start - floor) / dec) drops, plus the starting level (as auctions/config).
  const lastStep = Number((start - floor + dec - 1n) / dec);
  const step = Math.floor(Math.max(0, t - Date.parse(rules.startsAt)) / stepMs);
  if (step > lastStep) return null;
  const p = start - BigInt(step) * dec;
  return p < floor ? floor : p;
}
