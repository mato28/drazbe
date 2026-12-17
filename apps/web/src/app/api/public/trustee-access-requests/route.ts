import { requestTrusteeAccess } from '@domik/core';
import { trusteeAccessRequestSchema } from '@domik/shared';
import { handlePublic, jsonBody } from '@/server/api';
import { serverConfig } from '@/server/config';
import { clientIp, enforceRateLimit } from '@/server/rate-limit';
import { serviceContext } from '@/server/services';

/** "Dostop za upravitelje": a trustee asks the operator for an account. */
export function POST(request: Request): Promise<Response> {
  return handlePublic(async () => {
    const input = await jsonBody(request, trusteeAccessRequestSchema);
    // After validation, so fixing a typo in the form does not use up the limit.
    enforceRateLimit('contactForm', `ip:${clientIp(request)}`);
    await requestTrusteeAccess(serviceContext(), input, serverConfig().OPERATOR_EMAIL);
    return new Response(null, { status: 204 });
  });
}
