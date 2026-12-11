import { type PublicAuctionListItem } from '@domik/core';
import { PUBLIC_PHASE_LABEL } from '@domik/shared';
import { Radio, Timer } from 'lucide-react';
import Link from 'next/link';
import { formatBidCount, formatDayMonth, formatEuros, formatTimeLeft } from '@/lib/format';
import { publicDocumentUrl } from '@/lib/site';
import { cn } from '@/lib/utils';
import styles from './auction-card.module.css';

const HOUR_MS = 3600 * 1000;

/**
 * Timer chip on the photo (Figma "Timer Chip"): live = white with the live icon, ending within
 * the hour = inverted navy, upcoming = clock icon in muted grey. `still` shows the live icon's
 * rest frame (Figma motion rules: on Domov nothing loops but live data).
 */
function TimerChip({
  auction: a,
  now,
  still,
}: {
  auction: PublicAuctionListItem;
  now: Date;
  still: boolean;
}) {
  const live = a.phase === 'LIVE';
  const left = live && a.endsAt ? formatTimeLeft(a.endsAt, now) : null;
  const endingSoon =
    left !== null && a.endsAt !== null && a.endsAt.getTime() - now.getTime() < HOUR_MS;
  const upcoming = a.phase === 'REGISTRATION_OPEN' || a.phase === 'REGISTRATION_CLOSED';
  const text = live
    ? (left ?? 'V teku')
    : upcoming
      ? `Začne ${formatDayMonth(a.startsAt)}`
      : PUBLIC_PHASE_LABEL[a.phase];

  return (
    <span
      className={cn(
        'absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-lg px-[9px] py-[5px] text-xs leading-[18px] font-semibold whitespace-nowrap num',
        endingSoon ? 'bg-navy text-white' : 'bg-white',
        live ? !endingSoon && 'text-navy' : 'text-mist-700',
      )}
    >
      {live ? (
        <Radio
          aria-hidden
          size={14}
          strokeWidth={1.5}
          className={cn(!still && styles.live, endingSoon ? 'text-live-300' : 'text-live')}
        />
      ) : upcoming ? (
        <Timer aria-hidden size={14} strokeWidth={1.5} />
      ) : null}
      {text}
    </span>
  );
}

/** Right-hand note under the price: bid count, "Navzdol" for a descending auction, or "Izklicna cena". */
function priceNote(a: PublicAuctionListItem, live: boolean, upcoming: boolean): string | null {
  if (live && a.bidCount > 0) return formatBidCount(a.bidCount);
  if (live && a.type === 'DESCENDING') return 'Navzdol';
  return live || upcoming ? 'Izklicna cena' : null;
}

/** Lot card (Figma "Lot Card"): photo with timer chip, title, location, price and bid count. */
export function AuctionCard({
  auction: a,
  now,
  stillLiveIcon = false,
}: {
  auction: PublicAuctionListItem;
  now: Date;
  stillLiveIcon?: boolean;
}) {
  const live = a.phase === 'LIVE';
  const upcoming = a.phase === 'REGISTRATION_OPEN' || a.phase === 'REGISTRATION_CLOSED';
  const price = live && a.currentPriceCents !== null ? a.currentPriceCents : a.startingPriceCents;
  const note = priceNote(a, live, upcoming);

  return (
    <article
      className={cn(
        styles.card,
        'relative flex h-full flex-col overflow-hidden rounded-[18px] border border-mist-500',
        upcoming ? 'bg-mist-100' : 'bg-white',
      )}
    >
      {a.coverPhotoId ? (
        <div aria-hidden className={styles.photo}>
          {/* eslint-disable-next-line @next/next/no-img-element -- served via a signed-URL redirect */}
          <img src={publicDocumentUrl(a.coverPhotoId)} alt="" loading="lazy" />
          <div className={styles.blur}>
            {/* eslint-disable-next-line @next/next/no-img-element -- same image, blurred */}
            <img src={publicDocumentUrl(a.coverPhotoId)} alt="" loading="lazy" />
          </div>
          <div className={styles.wash} />
        </div>
      ) : (
        <div aria-hidden className="absolute inset-0 bg-placeholder" />
      )}

      <div className="relative aspect-[308/227] shrink-0">
        <TimerChip auction={a} now={now} still={stillLiveIcon} />
      </div>

      <div className="relative flex flex-1 flex-col gap-0.5 px-4 pt-3.5 pb-4">
        <h3 className="truncate text-base leading-6 font-semibold text-navy">
          <Link
            href={`/drazbe/${a.id}`}
            title={a.title}
            className="outline-none after:absolute after:inset-0 after:rounded-[18px] focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {a.title}
          </Link>
        </h3>
        {a.municipality && <p className="text-sm leading-5 text-mist-700">{a.municipality}</p>}
        <div className="mt-auto flex items-baseline justify-between gap-3 pt-3 whitespace-nowrap">
          <p
            className={cn(
              'text-2xl leading-8 font-bold num',
              upcoming ? 'text-navy-700' : 'text-navy',
            )}
          >
            {formatEuros(price)}
          </p>
          {note && <p className="text-sm leading-5 font-medium text-mist-700 num">{note}</p>}
        </div>
      </div>
    </article>
  );
}
