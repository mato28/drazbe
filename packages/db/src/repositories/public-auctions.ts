import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { type Executor } from '../client';
import { auctions, bids, documents, insolvencyCases, lots, trustees } from '../schema';

type AuctionStatus = (typeof auctions.$inferSelect)['status'];
type AuctionType = (typeof auctions.$inferSelect)['type'];
type PropertyKind = (typeof lots.$inferSelect)['propertyKind'];
type LotType = (typeof lots.$inferSelect)['type'];

/** Phases the public can filter by (derived from status + registration deadline). */
export type PublicListPhase = 'REGISTRATION_OPEN' | 'REGISTRATION_CLOSED' | 'LIVE';

export interface PublicAuctionFilter {
  /** Statuses that may appear at all. The caller (core) decides what is public. */
  statuses: readonly AuctionStatus[];
  now: Date;
  phase?: PublicListPhase | undefined;
  auctionType?: AuctionType | undefined;
  lotType?: LotType | undefined;
  /** Kind of real estate: implies the real-estate category. */
  propertyKind?: PropertyKind | undefined;
  municipality?: string | undefined;
  minPriceCents?: bigint | undefined;
  maxPriceCents?: bigint | undefined;
  /** Case-insensitive match on lot title, town or case number. */
  search?: string | undefined;
  minAreaM2?: number | undefined;
  maxAreaM2?: number | undefined;
  /** Starting price at least this many % below the appraised value. */
  belowAppraisalPct?: number | undefined;
  /** The auction ends (or, if descending, would end at the floor) by this instant. */
  endsBy?: Date | undefined;
}

export type PublicAuctionSort = 'ENDS_SOON' | 'NEWEST' | 'PRICE_ASC';

/**
 * When the auction ends: `ends_at`, or for a descending auction without one the end of its
 * price ladder (same formula as core `descendingSchedule`: ceil(range / decrement) + 1 steps).
 */
const effectiveEnd = sql<Date>`coalesce(${auctions.endsAt}, ${auctions.startsAt} + make_interval(secs => ${auctions.stepDurationSec} * (ceil((${auctions.startingPriceCents} - ${auctions.floorPriceCents})::numeric / nullif(${auctions.priceDecrementCents}, 0)) + 1)))`;

/** `%` and `_` in user input are literal characters, not wildcards. */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function phaseCondition(phase: PublicListPhase, now: Date): SQL | undefined {
  switch (phase) {
    case 'REGISTRATION_OPEN':
      return and(eq(auctions.status, 'PUBLISHED'), gt(auctions.registrationDeadline, now));
    case 'REGISTRATION_CLOSED':
      return or(
        eq(auctions.status, 'REGISTRATION_CLOSED'),
        and(eq(auctions.status, 'PUBLISHED'), lte(auctions.registrationDeadline, now)),
      );
    case 'LIVE':
      return inArray(auctions.status, ['LIVE', 'PREEMPTION']);
  }
}

/** Public = in an allowed status AND actually published at some point (never a bare draft). */
function isPublic(statuses: readonly AuctionStatus[]): SQL | undefined {
  return and(inArray(auctions.status, [...statuses]), isNotNull(auctions.publishedAt));
}

function where(f: PublicAuctionFilter): SQL | undefined {
  return and(
    isPublic(f.statuses),
    f.phase ? phaseCondition(f.phase, f.now) : undefined,
    f.auctionType ? eq(auctions.type, f.auctionType) : undefined,
    f.lotType ? eq(lots.type, f.lotType) : undefined,
    f.propertyKind
      ? and(eq(lots.type, 'REAL_ESTATE'), eq(lots.propertyKind, f.propertyKind))
      : undefined,
    f.municipality ? eq(lots.municipality, f.municipality) : undefined,
    f.minPriceCents !== undefined ? gte(auctions.startingPriceCents, f.minPriceCents) : undefined,
    f.maxPriceCents !== undefined ? lte(auctions.startingPriceCents, f.maxPriceCents) : undefined,
    f.search
      ? or(
          ilike(lots.title, likePattern(f.search)),
          ilike(lots.municipality, likePattern(f.search)),
          ilike(insolvencyCases.caseNumber, likePattern(f.search)),
        )
      : undefined,
    f.minAreaM2 !== undefined ? gte(lots.areaM2, String(f.minAreaM2)) : undefined,
    f.maxAreaM2 !== undefined ? lte(lots.areaM2, String(f.maxAreaM2)) : undefined,
    f.belowAppraisalPct !== undefined
      ? sql`${lots.appraisalValueCents} > 0 and ${auctions.startingPriceCents} * 100 <= ${lots.appraisalValueCents} * ${100 - f.belowAppraisalPct}`
      : undefined,
    f.endsBy ? sql`${effectiveEnd} <= ${f.endsBy.toISOString()}::timestamptz` : undefined,
  );
}

const ORDER: Record<PublicAuctionSort, SQL[]> = {
  ENDS_SOON: [sql`${effectiveEnd} asc nulls last`, asc(auctions.id)],
  NEWEST: [desc(auctions.publishedAt), asc(auctions.id)],
  PRICE_ASC: [asc(auctions.startingPriceCents), asc(auctions.id)],
};

/** Read-only queries behind the public pages. Joins are explicit so nothing leaks by accident. */
export function publicAuctionsRepository(db: Executor) {
  const base = () =>
    db
      .select({ auction: auctions, lot: lots, case: insolvencyCases, trustee: trustees })
      .from(auctions)
      .innerJoin(lots, eq(auctions.lotId, lots.id))
      .innerJoin(insolvencyCases, eq(lots.caseId, insolvencyCases.id))
      .innerJoin(trustees, eq(insolvencyCases.trusteeId, trustees.id));

  return {
    async list(
      filter: PublicAuctionFilter,
      limit: number,
      offset: number,
      sort: PublicAuctionSort = 'ENDS_SOON',
    ) {
      return base()
        .where(where(filter))
        .orderBy(...ORDER[sort])
        .limit(limit)
        .offset(offset);
    },

    async count(filter: PublicAuctionFilter): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(auctions)
        .innerJoin(lots, eq(auctions.lotId, lots.id))
        .innerJoin(insolvencyCases, eq(lots.caseId, insolvencyCases.id))
        .where(where(filter));
      return row?.n ?? 0;
    },

    /** Distinct towns that currently have a listed auction (for the location filter). */
    async listMunicipalities(statuses: readonly AuctionStatus[]): Promise<string[]> {
      const rows = await db
        .selectDistinct({ municipality: lots.municipality })
        .from(auctions)
        .innerJoin(lots, eq(auctions.lotId, lots.id))
        .where(isPublic(statuses))
        .orderBy(asc(lots.municipality));
      return rows.map((r) => r.municipality).filter((m): m is string => m !== null && m !== '');
    },

    async findById(id: string, statuses: readonly AuctionStatus[]) {
      const [row] = await base().where(and(eq(auctions.id, id), isPublic(statuses)));
      return row;
    },

    /** Documents of the given lots, oldest first. */
    async listLotDocuments(lotIds: string[]) {
      if (lotIds.length === 0) return [];
      return db
        .select()
        .from(documents)
        .where(and(eq(documents.ownerType, 'LOT'), inArray(documents.ownerId, lotIds)))
        .orderBy(asc(documents.createdAt));
    },

    /** The first (cover) photo of each lot that has one: `lotId -> documentId`. */
    async listCoverPhotoIds(lotIds: string[]): Promise<Map<string, string>> {
      if (lotIds.length === 0) return new Map();
      const rows = await db
        .selectDistinctOn([documents.ownerId], { lotId: documents.ownerId, id: documents.id })
        .from(documents)
        .where(
          and(
            eq(documents.ownerType, 'LOT'),
            eq(documents.kind, 'PHOTO'),
            inArray(documents.ownerId, lotIds),
          ),
        )
        .orderBy(documents.ownerId, asc(documents.createdAt), asc(documents.id));
      return new Map(rows.map((r) => [r.lotId, r.id]));
    },

    /** Number of accepted bids per auction (auctions without bids are absent). */
    async countBids(auctionIds: string[]): Promise<Map<string, number>> {
      if (auctionIds.length === 0) return new Map();
      const rows = await db
        .select({ auctionId: bids.auctionId, n: count() })
        .from(bids)
        .where(inArray(bids.auctionId, auctionIds))
        .groupBy(bids.auctionId);
      return new Map(rows.map((r) => [r.auctionId, r.n]));
    },

    /** Does this lot have an auction in one of `statuses`? */
    async lotHasAuctionIn(lotId: string, statuses: readonly AuctionStatus[]): Promise<boolean> {
      const [row] = await db
        .select({ n: count() })
        .from(auctions)
        .where(and(eq(auctions.lotId, lotId), isPublic(statuses)));
      return (row?.n ?? 0) > 0;
    },
  };
}
