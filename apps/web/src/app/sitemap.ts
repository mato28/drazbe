import { publicService } from '@domik/core';
import { LOT_TYPE_SLUG, LOT_TYPES } from '@domik/shared';
import type { MetadataRoute } from 'next';
import { serviceContext } from '@/server/services';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.APP_URL ?? 'http://localhost:3000';
  const auctions = await publicService.listPublicAuctionIds(serviceContext());
  return [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/drazbe`, changeFrequency: 'hourly', priority: 0.9 },
    ...LOT_TYPES.map((t) => ({
      url: `${base}/drazbe?kategorija=${LOT_TYPE_SLUG[t]}`,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
    { url: `${base}/kako-deluje`, changeFrequency: 'monthly', priority: 0.5 },
    ...auctions.map((a) => ({
      url: `${base}/drazbe/${a.id}`,
      lastModified: a.updatedAt,
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
  ];
}
