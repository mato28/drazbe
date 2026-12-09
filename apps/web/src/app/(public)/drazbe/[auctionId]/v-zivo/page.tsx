import { permanentRedirect } from 'next/navigation';

/** The live auction now runs on the auction page itself; old links keep working. */
export default async function LiveAuctionRedirect({
  params,
}: {
  params: Promise<{ auctionId: string }>;
}) {
  const { auctionId } = await params;
  permanentRedirect(`/drazbe/${encodeURIComponent(auctionId)}`);
}
