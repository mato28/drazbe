import { type PublicAuctionListItem } from '@domik/core';
import { PUBLIC_PHASE_LABEL } from '@domik/shared';
import { Radio, Timer } from 'lucide-react';
import Link from 'next/link';
import { formatBidCount, formatDayMonth, formatEuros, formatTimeLeft } from '@/lib/format';
import { publicDocumentUrl } from '@/lib/site';
import { cn } from '@/lib/utils';
import styles from './auction-card.module.css';

const DAY_MS = 24 * 3600 * 1000;

/**
 * Timer chip on the photo (Figma "Timer Chip"): live = white with the animated live icon,
 * ending within a day = inverted navy, upcoming = clock icon in muted grey.
 */
function TimerChip({ auction: a, now }: { auction: PublicAuctionListItem; now: Date }) {
  const live = a.phase === 'LIVE';
  const left = live && a.endsAt ? formatTimeLeft(a.endsAt, now) : null;
  const endingSoon =
    left !== null && a.endsAt !== null && a.endsAt.getTime() - now.getTime() < DAY_MS;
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
          className={cn(styles.live, endingSoon ? 'text-live-300' : 'text-live')}
        />
      ) : upcoming ? (
        <Timer aria-hidden size={14} strokeWidth={1.5} />
      ) : null}
      {text}
    </span>
  );
}

/** Lot card (Figma "Lot Card"): photo with timer chip, title, location, price and bid count. */
export function AuctionCard({ auction: a, now }: { auction: PublicAuctionListItem; now: Date }) {
  const live = a.phase === 'LIVE';
  const price = live && a.currentPriceCents !== null ? a.currentPriceCents : a.startingPriceCents;

  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded-[18px] border border-mist-500 bg-white">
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
        <TimerChip auction={a} now={now} />
      </div>

      <div className="relative flex flex-1 flex-col gap-0.5 px-4 pt-3.5 pb-4">
        <h3 className="truncate text-base leading-6 font-semibold text-navy">
          <Link href={`/drazbe/${a.id}`} title={a.title} className="after:absolute after:inset-0">
            {a.title}
          </Link>
        </h3>
        {a.municipality && <p className="text-sm leading-5 text-mist-700">{a.municipality}</p>}
        <div className="mt-auto flex items-baseline justify-between gap-3 pt-3 whitespace-nowrap">
          <p className="text-2xl leading-8 font-bold text-navy num">{formatEuros(price)}</p>
          {live && a.bidCount > 0 && (
            <p className="text-sm leading-5 font-medium text-mist-700 num">
              {formatBidCount(a.bidCount)}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
