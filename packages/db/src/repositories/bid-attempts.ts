import { asc, eq, getTableColumns } from 'drizzle-orm';
import { one } from './_util';
import { type Executor } from '../client';
import { auctionRegistrations, bidAttempts } from '../schema';

export type BidAttemptRow = typeof bidAttempts.$inferSelect;
export type NewBidAttempt = Omit<typeof bidAttempts.$inferInsert, 'id'>;
export type BidAttemptWithPseudonym = BidAttemptRow & { pseudonym: string | null };

/** Append-only (DB trigger): no update/delete. */
export function bidAttemptsRepository(db: Executor) {
  return {
    async append(data: NewBidAttempt): Promise<BidAttemptRow> {
      return one(await db.insert(bidAttempts).values(data).returning());
    },
    /** All attempts of an auction in arrival order, with the pseudonym when registered. */
    async listByAuction(auctionId: string): Promise<BidAttemptWithPseudonym[]> {
      return db
        .select({ ...getTableColumns(bidAttempts), pseudonym: auctionRegistrations.pseudonym })
        .from(bidAttempts)
        .leftJoin(auctionRegistrations, eq(bidAttempts.registrationId, auctionRegistrations.id))
        .where(eq(bidAttempts.auctionId, auctionId))
        .orderBy(asc(bidAttempts.receivedAt), asc(bidAttempts.id));
    },
  };
}
