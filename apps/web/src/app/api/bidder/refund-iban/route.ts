import { bidderService } from '@domik/core';
import { refundIbanSchema } from '@domik/shared';
import { BIDDER, handle, jsonBody } from '@/server/api';
import { serviceContext } from '@/server/services';

/** Profile → Vračilo varščin: the bidder's default refund account. */
export function PUT(request: Request): Promise<Response> {
  return handle(request, BIDDER, async (actor) => {
    const { iban } = await jsonBody(request, refundIbanSchema);
    const row = await bidderService.saveRefundIban(serviceContext(), actor, iban);
    return { refundIban: row.refundIban };
  });
}
