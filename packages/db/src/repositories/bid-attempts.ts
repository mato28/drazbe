import { and, asc, desc, eq, getTableColumns, isNotNull, sql } from 'drizzle-orm';
import { one } from './_util';
import { type Executor } from '../client';
import { auctionRegistrations, auctions, bidAttempts, bidAttemptSeals } from '../schema';

export type BidAttemptRow = typeof bidAttempts.$inferSelect;
export type NewBidAttempt = Omit<
  typeof bidAttempts.$inferInsert,
  'id' | 'seq' | 'prevHash' | 'hash'
>;
export type BidAttemptWithPseudonym = BidAttemptRow & { pseudonym: string | null };
export type BidAttemptSealRow = typeof bidAttemptSeals.$inferSelect;

/** Previous link of an auction's attempt chain (null: the chain is empty). */
export interface AttemptChainHead {
  seq: number;
  hash: string;
}
export interface AttemptChainLink {
  seq: number;
  prevHash: string;
  hash: string;
}

/** Append-only (DB trigger): no update/delete; every new row continues the chain. */
export function bidAttemptsRepository(db: Executor) {
  return {
    /**
     * Appends the next link of the auction's attempt chain. `link` computes seq/prevHash/hash
     * from the current head (core owns the hash format). The chain is serialized on the auction
     * row lock — the same lock, taken first, as the bid transaction (which already holds it), so
     * refused and accepted attempts line up without a second lock that could deadlock.
     */
    async appendChained(
      data: NewBidAttempt,
      link: (head: AttemptChainHead | null) => AttemptChainLink,
    ): Promise<BidAttemptRow> {
      return db.transaction(async (tx) => {
        await tx
          .select({ id: auctions.id })
          .from(auctions)
          .where(eq(auctions.id, data.auctionId))
          .for('update');
        const [head] = await tx
          .select({ seq: bidAttempts.seq, hash: bidAttempts.hash })
          .from(bidAttempts)
          .where(and(eq(bidAttempts.auctionId, data.auctionId), isNotNull(bidAttempts.seq)))
          .orderBy(desc(bidAttempts.seq))
          .limit(1);
        const prev = head ?? null;
        return one(
          await tx
            .insert(bidAttempts)
            .values({ ...data, ...link(prev) })
            .returning(),
        );
      });
    },
    /** Head of the auction's attempt chain (undefined: no attempts yet). */
    async findLast(auctionId: string): Promise<BidAttemptRow | undefined> {
      const [row] = await db
        .select()
        .from(bidAttempts)
        .where(eq(bidAttempts.auctionId, auctionId))
        .orderBy(desc(bidAttempts.seq))
        .limit(1);
      return row;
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
    /** Chain heads not yet covered by a seal (one per auction), oldest first. */
    async listUnsealedHeads(
      limit: number,
    ): Promise<{ auctionId: string; seq: number; hash: string }[]> {
      const rows = await db.execute<{ auction_id: string; seq: number; hash: string }>(sql`
        SELECT h.auction_id, h.seq, h.hash
        FROM (
          SELECT DISTINCT ON (a.auction_id) a.auction_id, a.seq, a.hash, a.received_at
          FROM bid_attempts a
          WHERE a.seq IS NOT NULL
          ORDER BY a.auction_id, a.seq DESC
        ) h
        WHERE h.seq > COALESCE(
          (SELECT max(s.up_to_seq) FROM bid_attempt_seals s WHERE s.auction_id = h.auction_id), 0)
        ORDER BY h.received_at
        LIMIT ${limit}`);
      return rows.map((r) => ({ auctionId: r.auction_id, seq: r.seq, hash: r.hash }));
    },
    async appendSeal(
      data: Omit<typeof bidAttemptSeals.$inferInsert, 'id'>,
    ): Promise<BidAttemptSealRow> {
      return one(await db.insert(bidAttemptSeals).values(data).returning());
    },
    async listSeals(auctionId: string): Promise<BidAttemptSealRow[]> {
      return db
        .select()
        .from(bidAttemptSeals)
        .where(eq(bidAttemptSeals.auctionId, auctionId))
        .orderBy(asc(bidAttemptSeals.upToSeq));
    },
  };
}
