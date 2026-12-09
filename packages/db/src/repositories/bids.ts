import { and, asc, count, desc, eq, getTableColumns, inArray, isNull, max, sql } from 'drizzle-orm';
import { one } from './_util';
import { type Executor } from '../client';
import { auctionRegistrations, bids } from '../schema';

export type BidRow = typeof bids.$inferSelect;
export type NewBid = Omit<typeof bids.$inferInsert, 'id' | 'tsaToken'>;
/** A bid with the pseudonym it was placed under (part of the hash input). */
export type BidWithPseudonym = BidRow & { pseudonym: string };

/** Append-only: there is intentionally no update/delete here (the DB enforces it too). */
export function bidsRepository(db: Executor) {
  return {
    async append(data: NewBid): Promise<BidRow> {
      return one(await db.insert(bids).values(data).returning());
    },
    async findLast(auctionId: string): Promise<BidRow | undefined> {
      return db.query.bids.findFirst({
        where: eq(bids.auctionId, auctionId),
        orderBy: desc(bids.seq),
      });
    },
    async listByAuction(auctionId: string): Promise<BidRow[]> {
      return db.query.bids.findMany({
        where: eq(bids.auctionId, auctionId),
        orderBy: asc(bids.seq),
      });
    },
    async findByIdempotencyKey(
      registrationId: string,
      idempotencyKey: string,
    ): Promise<BidRow | undefined> {
      return db.query.bids.findFirst({
        where: and(
          eq(bids.registrationId, registrationId),
          eq(bids.idempotencyKey, idempotencyKey),
        ),
      });
    },
    /** The full bid log of an auction in chain order, with pseudonyms. */
    async listByAuctionWithPseudonym(auctionId: string): Promise<BidWithPseudonym[]> {
      return db
        .select({ ...getTableColumns(bids), pseudonym: auctionRegistrations.pseudonym })
        .from(bids)
        .innerJoin(auctionRegistrations, eq(bids.registrationId, auctionRegistrations.id))
        .where(eq(bids.auctionId, auctionId))
        .orderBy(asc(bids.seq));
    },
    /** The newest `limit` bids with pseudonyms, newest first (the live feed). */
    async listRecentWithPseudonym(auctionId: string, limit: number): Promise<BidWithPseudonym[]> {
      return db
        .select({ ...getTableColumns(bids), pseudonym: auctionRegistrations.pseudonym })
        .from(bids)
        .innerJoin(auctionRegistrations, eq(bids.registrationId, auctionRegistrations.id))
        .where(eq(bids.auctionId, auctionId))
        .orderBy(desc(bids.seq))
        .limit(limit);
    },
    async countByAuction(auctionId: string): Promise<number> {
      const [row] = await db.select({ n: count() }).from(bids).where(eq(bids.auctionId, auctionId));
      return row?.n ?? 0;
    },
    /**
     * Per auction: the highest bid, and the highest bid placed by one of `registrationIds`
     * (the caller's own registrations). One grouped query instead of loading every bid.
     */
    async highestByAuctions(
      auctionIds: string[],
      registrationIds: string[],
    ): Promise<{ auctionId: string; highestCents: bigint | null; mineCents: bigint | null }[]> {
      if (auctionIds.length === 0) return [];
      const mine =
        registrationIds.length > 0
          ? sql<
              bigint | null
            >`max(${bids.amountCents}) filter (where ${inArray(bids.registrationId, registrationIds)})`.mapWith(
              bids.amountCents,
            )
          : sql<null>`null`;
      return db
        .select({ auctionId: bids.auctionId, highestCents: max(bids.amountCents), mineCents: mine })
        .from(bids)
        .where(inArray(bids.auctionId, auctionIds))
        .groupBy(bids.auctionId);
    },
    async listMissingTimestamp(limit: number): Promise<BidRow[]> {
      return db.query.bids.findMany({
        where: isNull(bids.tsaToken),
        orderBy: asc(bids.serverTime),
        limit,
      });
    },
    /** The only permitted mutation: attach the TSA token once. Returns false if already set. */
    async attachTsaToken(id: string, token: string): Promise<boolean> {
      const rows = await db
        .update(bids)
        .set({ tsaToken: token })
        .where(and(eq(bids.id, id), isNull(bids.tsaToken)))
        .returning({ id: bids.id });
      return rows.length === 1;
    },
  };
}
