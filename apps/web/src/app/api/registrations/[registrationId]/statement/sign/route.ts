import { statementSigningService } from '@domik/core';
import { type StatementSignatureDto, statementSignatureSchema } from '@domik/shared';
import { BIDDER, handle, idParam, jsonBody } from '@/server/api';
import { requestMeta } from '@/server/bid-request';
import { serviceContext } from '@/server/services';

/** "Podpiši dokument": the bidder signs their statement in the portal. */
export function POST(
  request: Request,
  { params }: { params: Promise<{ registrationId: string }> },
): Promise<Response> {
  return handle(request, BIDDER, async (actor): Promise<StatementSignatureDto> => {
    const id = await idParam(params, 'registrationId');
    const input = await jsonBody(request, statementSignatureSchema);
    const sig = await statementSigningService.signStatement(
      serviceContext(),
      actor,
      id,
      input,
      requestMeta(request),
    );
    return {
      id: sig.id,
      documentId: sig.documentId,
      signerName: sig.signerName,
      signedAt: sig.signedAt.toISOString(),
    };
  });
}
