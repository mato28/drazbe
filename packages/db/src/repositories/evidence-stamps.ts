import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { one } from './_util';
import { type Executor } from '../client';
import { evidenceStamps } from '../schema';

export type EvidenceStampRow = typeof evidenceStamps.$inferSelect;

/** Insert-only (DB trigger); the only update is attaching the TSA token once. */
export function evidenceStampsRepository(db: Executor) {
  return {
    /** Next stamp of the auction. Call inside the transaction that locks the auction row. */
    async append(data: {
      auctionId: string;
      kind: string;
      subject: string;
      subjectHash: string;
      createdAt: Date;
    }): Promise<EvidenceStampRow> {
      const [last] = await db
        .select({ seq: evidenceStamps.seq })
        .from(evidenceStamps)
        .where(eq(evidenceStamps.auctionId, data.auctionId))
        .orderBy(desc(evidenceStamps.seq))
        .limit(1);
      return one(
        await db
          .insert(evidenceStamps)
          .values({ ...data, seq: (last?.seq ?? 0) + 1 })
          .returning(),
      );
    },
    async listByAuction(auctionId: string): Promise<EvidenceStampRow[]> {
      return db
        .select()
        .from(evidenceStamps)
        .where(eq(evidenceStamps.auctionId, auctionId))
        .orderBy(asc(evidenceStamps.seq));
    },
    async listMissingTimestamp(limit: number): Promise<EvidenceStampRow[]> {
      return db
        .select()
        .from(evidenceStamps)
        .where(isNull(evidenceStamps.tsaToken))
        .orderBy(asc(evidenceStamps.createdAt))
        .limit(limit);
    },
    async attachTsaToken(id: string, token: string): Promise<boolean> {
      const rows = await db
        .update(evidenceStamps)
        .set({ tsaToken: token })
        .where(and(eq(evidenceStamps.id, id), isNull(evidenceStamps.tsaToken)))
        .returning({ id: evidenceStamps.id });
      return rows.length === 1;
    },
  };
}
