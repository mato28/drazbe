import { desc, eq, inArray, sql } from 'drizzle-orm';
import { one } from './_util';
import { type Executor } from '../client';
import {
  auctionRegistrations,
  auctions,
  bidderProfiles,
  insolvencyCases,
  lots,
  users,
} from '../schema';

export type BidderProfileRow = typeof bidderProfiles.$inferSelect;
export type NewBidderProfile = typeof bidderProfiles.$inferInsert;
export type VerificationStatus = BidderProfileRow['status'];
export type LotType = BidderProfileRow['notifyCategories'][number];
export type BidderProfilePatch = Partial<
  Omit<NewBidderProfile, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
>;

export function bidderProfilesRepository(db: Executor) {
  return {
    async create(data: NewBidderProfile): Promise<BidderProfileRow> {
      return one(await db.insert(bidderProfiles).values(data).returning());
    },
    async findById(id: string): Promise<BidderProfileRow | undefined> {
      return db.query.bidderProfiles.findFirst({ where: eq(bidderProfiles.id, id) });
    },
    async findByUserId(userId: string): Promise<BidderProfileRow | undefined> {
      return db.query.bidderProfiles.findFirst({ where: eq(bidderProfiles.userId, userId) });
    },
    async update(id: string, patch: BidderProfilePatch): Promise<BidderProfileRow | undefined> {
      const [row] = await db
        .update(bidderProfiles)
        .set(patch)
        .where(eq(bidderProfiles.id, id))
        .returning();
      return row;
    },
    /** Bidders who asked to hear about new auctions of this category, with their email. */
    async listSubscribersOfCategory(type: LotType) {
      return db
        .select({ profileId: bidderProfiles.id, email: users.email })
        .from(bidderProfiles)
        .innerJoin(users, eq(bidderProfiles.userId, users.id))
        .where(sql`${type}::lot_type = ANY(${bidderProfiles.notifyCategories})`);
    },
    /**
     * Bidders who registered for at least one auction of this trustee (the trustee may review
     * their identity), with email and phone; most recently changed first.
     */
    async listForTrustee(trusteeId: string) {
      const registeredWithTrustee = db
        .select({ id: auctionRegistrations.bidderId })
        .from(auctionRegistrations)
        .innerJoin(auctions, eq(auctionRegistrations.auctionId, auctions.id))
        .innerJoin(lots, eq(auctions.lotId, lots.id))
        .innerJoin(insolvencyCases, eq(lots.caseId, insolvencyCases.id))
        .where(eq(insolvencyCases.trusteeId, trusteeId));
      return db
        .select({ profile: bidderProfiles, email: users.email, phone: users.phone })
        .from(bidderProfiles)
        .innerJoin(users, eq(bidderProfiles.userId, users.id))
        .where(inArray(bidderProfiles.id, registeredWithTrustee))
        .orderBy(desc(bidderProfiles.updatedAt));
    },
    async setStatus(
      id: string,
      status: VerificationStatus,
      verifiedBy: string | null,
      at: Date,
    ): Promise<BidderProfileRow | undefined> {
      const [row] = await db
        .update(bidderProfiles)
        .set({ status, verifiedBy, verifiedAt: status === 'VERIFIED' ? at : null })
        .where(eq(bidderProfiles.id, id))
        .returning();
      return row;
    },
  };
}
