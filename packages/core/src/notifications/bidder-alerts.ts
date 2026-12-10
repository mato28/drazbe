import type { AuctionRow, LotRow, Repositories } from '@domik/db';
import { formatCents, formatDateTime, LOT_CATEGORY_LABEL } from '@domik/shared';
import { type ServiceContext } from '../context';

/** Optional emails a bidder can switch off under Profil → Obvestila. */
export const notificationSettingsUrl = (appUrl: string): string =>
  `${appUrl}/drazitelj/profil#obvestila`;

const bidderAuctionUrl = (appUrl: string, auctionId: string): string =>
  `${appUrl}/drazitelj/drazbe/${auctionId}`;

/** One hour before the end, as in the design ("1 uro pred koncem dražbe"). */
export const ENDING_SOON_MS = 3600_000;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "še 2 dni", "še 3 h", "še 12 min", "manj kot minuta". */
export function timeLeftLabel(from: Date, to: Date): string {
  const ms = to.getTime() - from.getTime();
  if (ms < MINUTE) return 'manj kot minuta';
  if (ms < HOUR) return `še ${String(Math.floor(ms / MINUTE))} min`;
  if (ms < DAY) return `še ${String(Math.floor(ms / HOUR))} h`;
  const days = Math.floor(ms / DAY);
  return `še ${String(days)} ${days === 1 ? 'dan' : days === 2 ? 'dneva' : 'dni'}`;
}

/**
 * Inside the bid transaction: tell the bidder who led until now that they were outbid, unless
 * they switched this email off. Once per bid.
 */
export async function notifyOutbid(
  tx: Repositories,
  appUrl: string,
  previousLeaderRegistrationId: string,
  bid: { id: string; amountCents: bigint },
  previousPriceCents: bigint,
  after: AuctionRow,
  now: Date,
): Promise<void> {
  const r = await tx.auctionRegistrations.findDetailed(previousLeaderRegistrationId);
  if (!r?.bidder.notifyOutbid) return;
  await tx.notificationsOutbox.enqueue({
    template: 'bid.outbid',
    recipient: r.user.email,
    payload: {
      lotTitle: r.lot.title,
      highest: formatCents(bid.amountCents),
      yours: formatCents(previousPriceCents),
      timeLeft: after.endsAt ? timeLeftLabel(now, after.endsAt) : '—',
      url: bidderAuctionUrl(appUrl, after.id),
      settingsUrl: notificationSettingsUrl(appUrl),
    },
    dedupeKey: `bid.outbid:${bid.id}`,
  });
}

/**
 * Worker job: one email per approved bidder when a running auction has less than an hour left.
 * Anti-sniping extensions do not repeat it. Returns the number of emails queued.
 */
export async function runEndingSoonReminders(
  ctx: Pick<ServiceContext, 'uow' | 'clock' | 'appUrl'>,
): Promise<number> {
  const { repos } = ctx.uow;
  const now = ctx.clock.now();
  let queued = 0;
  for (const { auction, lotTitle } of await repos.auctions.listLiveEndingBy(
    new Date(now.getTime() + ENDING_SOON_MS),
  )) {
    if (!auction.endsAt || auction.endsAt.getTime() <= now.getTime()) continue;
    for (const { registration, bidder } of await repos.auctionRegistrations.listByAuctionWithBidder(
      auction.id,
    )) {
      if (registration.status !== 'APPROVED' || !bidder.notifyEndingSoon) continue;
      const user = await repos.users.findById(bidder.userId);
      if (!user) continue;
      const row = await repos.notificationsOutbox.enqueue({
        template: 'auction.ending_soon',
        recipient: user.email,
        payload: {
          lotTitle,
          price: formatCents(auction.currentPriceCents ?? auction.startingPriceCents),
          endsAt: formatDateTime(auction.endsAt),
          url: bidderAuctionUrl(ctx.appUrl, auction.id),
          settingsUrl: notificationSettingsUrl(ctx.appUrl),
        },
        dedupeKey: `auction.ending_soon:${registration.id}`,
      });
      if (row) queued += 1;
    }
  }
  return queued;
}

/** Inside the publish transaction: tell bidders who follow the lot's category. */
export async function notifyNewAuction(
  tx: Repositories,
  appUrl: string,
  auction: AuctionRow,
  lot: LotRow,
): Promise<void> {
  for (const s of await tx.bidderProfiles.listSubscribersOfCategory(lot.type)) {
    await tx.notificationsOutbox.enqueue({
      template: 'auction.new',
      recipient: s.email,
      payload: {
        lotTitle: lot.title,
        category: LOT_CATEGORY_LABEL[lot.type],
        startingPrice: formatCents(auction.startingPriceCents),
        startsAt: formatDateTime(auction.startsAt),
        registrationDeadline: formatDateTime(auction.registrationDeadline),
        url: `${appUrl}/drazbe/${auction.id}`,
        settingsUrl: notificationSettingsUrl(appUrl),
      },
      dedupeKey: `auction.new:${auction.id}:${s.profileId}`,
    });
  }
}
