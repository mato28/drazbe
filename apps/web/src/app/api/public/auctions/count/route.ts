import { publicService } from '@domik/core';
import { type PublicAuctionCount, publicAuctionQuerySchema } from '@domik/shared';
import { handlePublic } from '@/server/api';
import { serviceContext } from '@/server/services';

/** Number of listed auctions for the list filters in the query string (same names as /drazbe). */
export function GET(request: Request): Promise<Response> {
  return handlePublic(async (): Promise<PublicAuctionCount> => {
    const query = publicAuctionQuerySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    return { total: await publicService.countPublicAuctions(serviceContext(), query) };
  });
}
