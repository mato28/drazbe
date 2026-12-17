import { type TrusteeAccessRequest } from '@domik/shared';
import { type ServiceContext } from '../context';
import { formatTimestamp } from '../time-format';
import { normalizePhone } from '../validation/phone';

/**
 * Public form "Dostop za upravitelje": a trustee asks for an account. The request is emailed to
 * the operator (the outbox row keeps it if delivery fails); the operator checks the licence and
 * runs `create-trustee`. Nothing is created automatically.
 * Returns false when the request was dropped (honeypot filled, or the same email already asked
 * today), so the caller still answers success and a bot learns nothing.
 */
export async function requestTrusteeAccess(
  ctx: Pick<ServiceContext, 'uow' | 'clock'>,
  input: TrusteeAccessRequest,
  operatorEmail: string,
): Promise<boolean> {
  if (input.website) return false;
  const now = ctx.clock.now();
  const row = await ctx.uow.transaction((repos) =>
    repos.notificationsOutbox.enqueue({
      template: 'trustee.access_requested',
      recipient: operatorEmail,
      payload: {
        name: input.name,
        email: input.email,
        phone: normalizePhone(input.phone) ?? input.phone,
        licenseNumber: input.licenseNumber,
        firmName: input.firmName,
        message: input.message,
        receivedAt: formatTimestamp(now),
      },
      // One email per address per day: a double submit or a script does not flood the inbox.
      dedupeKey: `trustee-access:${input.email}:${now.toISOString().slice(0, 10)}`,
    }),
  );
  return row !== undefined;
}
