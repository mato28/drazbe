import { identityReviewService } from '@domik/core';
import { identityDecisionSchema } from '@domik/shared';
import { handle, idParam, jsonBody, TRUSTEE } from '@/server/api';
import { serviceContext } from '@/server/services';

/** Trustee, identity queue: "Potrdi identiteto" / "Zavrni". */
export function POST(
  request: Request,
  { params }: { params: Promise<{ profileId: string }> },
): Promise<Response> {
  return handle(request, TRUSTEE, async (actor) => {
    const id = await idParam(params, 'profileId');
    const decision = await jsonBody(request, identityDecisionSchema);
    const row = await identityReviewService.decideBidderIdentity(
      serviceContext(),
      actor,
      id,
      decision,
    );
    return { id: row.id, status: row.status, rejectionReason: row.rejectionReason };
  });
}
