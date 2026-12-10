import type { BidderProfileRow, DocumentRow } from '@domik/db';
import { type IdentityDecision } from '@domik/shared';
import { type Actor, type ServiceContext } from '../context';
import { DomainError, notFound } from '../errors';
import { requireTrustee } from '../trustee/access';
import { missingOnboardingSteps } from './service';

/** One bidder in the trustee's "Preverjanje identitete" queue. */
export interface IdentityReviewItem {
  profile: BidderProfileRow;
  email: string;
  phone: string | null;
  documents: DocumentRow[];
  /** What the bidder still has to upload; empty = ready to decide. */
  missing: string[];
}

/**
 * Bidders whose identity this trustee may review: those who registered for one of the
 * trustee's auctions. (A trustee never sees bidders who have not applied to them.)
 */
export async function listIdentityQueue(
  ctx: ServiceContext,
  actor: Actor,
): Promise<IdentityReviewItem[]> {
  const { repos } = ctx.uow;
  const trustee = await requireTrustee(repos, actor);
  const rows = await repos.bidderProfiles.listForTrustee(trustee.id);
  return Promise.all(
    rows.map(async ({ profile, email, phone }) => {
      const documents = await repos.documents.listByOwner('BIDDER_PROFILE', profile.id);
      return {
        profile,
        email,
        phone,
        documents,
        missing: missingOnboardingSteps(profile, documents),
      };
    }),
  );
}

/** Pending identities in the queue (the count next to "Preverjanje identitete"). */
export async function countPendingIdentities(ctx: ServiceContext, actor: Actor): Promise<number> {
  const trustee = await requireTrustee(ctx.uow.repos, actor);
  const rows = await ctx.uow.repos.bidderProfiles.listForTrustee(trustee.id);
  return rows.filter((r) => r.profile.status === 'PENDING').length;
}

/**
 * Applies a trustee's identity decision to a profile: shared by the queue and the review of a
 * single registration. The caller has checked that the trustee may review this bidder.
 */
export async function applyIdentityDecision(
  ctx: ServiceContext,
  actor: Actor,
  profile: BidderProfileRow,
  decision: IdentityDecision,
  context: Record<string, unknown>,
): Promise<BidderProfileRow> {
  if (!ctx.identity.requiresHumanReview) {
    throw new DomainError(
      'CONFLICT',
      'Identiteto preverja zunanji ponudnik in je ni mogoče potrditi ročno.',
    );
  }
  const docs = await ctx.uow.repos.documents.listByOwner('BIDDER_PROFILE', profile.id);
  if (decision.decision === 'VERIFIED' && missingOnboardingSteps(profile, docs).length > 0) {
    throw new DomainError(
      'CONFLICT',
      'Identitete ni mogoče potrditi, ker dražitelj ni naložil vseh dokumentov.',
    );
  }
  const now = ctx.clock.now();
  return ctx.uow.transaction(async (repos) => {
    const row = await repos.bidderProfiles.update(profile.id, {
      status: decision.decision,
      verifiedBy: actor.userId,
      verifiedAt: decision.decision === 'VERIFIED' ? now : null,
      rejectionReason: decision.decision === 'REJECTED' ? decision.reason : null,
    });
    if (!row) throw notFound('Profil dražitelja');
    await repos.auditLog.append({
      actorId: actor.userId,
      entity: 'bidder_profile',
      entityId: row.id,
      action: decision.decision === 'VERIFIED' ? 'identity.verified' : 'identity.rejected',
      before: { status: profile.status },
      after: {
        status: row.status,
        provider: ctx.identity.id,
        ...context,
        ...(decision.decision === 'REJECTED' ? { reason: decision.reason } : {}),
      },
      at: now,
    });
    return row;
  });
}

async function requireReviewableBidder(
  ctx: ServiceContext,
  actor: Actor,
  profileId: string,
): Promise<IdentityReviewItem> {
  const { repos } = ctx.uow;
  const trustee = await requireTrustee(repos, actor);
  const profile = await repos.bidderProfiles.findById(profileId);
  if (
    !profile ||
    !(await repos.auctionRegistrations.bidderHasRegistrationWithTrustee(profileId, trustee.id))
  ) {
    throw notFound('Dražitelj');
  }
  const [user, documents] = await Promise.all([
    repos.users.findById(profile.userId),
    repos.documents.listByOwner('BIDDER_PROFILE', profile.id),
  ]);
  return {
    profile,
    email: user?.email ?? '',
    phone: user?.phone ?? null,
    documents,
    missing: missingOnboardingSteps(profile, documents),
  };
}

export const getIdentityReview = requireReviewableBidder;

/** "Potrdi identiteto" / "Zavrni" in the identity queue. */
export async function decideBidderIdentity(
  ctx: ServiceContext,
  actor: Actor,
  profileId: string,
  decision: IdentityDecision,
): Promise<BidderProfileRow> {
  const { profile } = await requireReviewableBidder(ctx, actor, profileId);
  return applyIdentityDecision(ctx, actor, profile, decision, { via: 'identity_queue' });
}
