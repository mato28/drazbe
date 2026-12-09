import { publicService } from '@domik/core';
import { type PublicAuctionCount, publicAuctionQuerySchema } from '@domik/shared';
import { handlePublic } from '@/server/api';
import { clientIp, enforceRateLimit } from '@/server/rate-limit';
import { serviceContext } from '@/server/services';

/** Number of listed auctions for the list filters in the query string (same names as /drazbe). */
export function GET(request: Request): Promise<Response> {
  return handlePublic(async () => {
    enforceRateLimit('publicList', `ip:${clientIp(request)}`);
    const query = publicAuctionQuerySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const body: PublicAuctionCount = {
      total: await publicService.countPublicAuctions(serviceContext(), query),
    };
    // Toggling a filter back and forth in the sheet reuses the answer for a short while.
    return Response.json(body, { headers: { 'Cache-Control': 'private, max-age=15' } });
  });
}
