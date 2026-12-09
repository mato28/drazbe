import { type PublicAuctionSummary } from '@domik/core';
import { PUBLIC_PHASE_LABEL } from '@domik/shared';
import Link from 'next/link';
import { formatDayMonth, formatEuros, formatTimeLeft } from '@/lib/format';
import { publicDocumentUrl } from '@/lib/site';
import { cn } from '@/lib/utils';

/**
 * Small white label on the photo: time left while live ("2 h 14 min", orange under a day;
 * "3 dni" in blue), "Začne 15. 12." before the start, otherwise the outcome.
 */
function TimeLabel({ auction: a, now }: { auction: PublicAuctionSummary; now: Date }) {
  const upcoming = a.phase === 'REGISTRATION_OPEN' || a.phase === 'REGISTRATION_CLOSED';
  const left = a.phase === 'LIVE' && a.endsAt ? formatTimeLeft(a.endsAt, now) : null;
  const hot = left !== null && a.endsAt !== null && a.endsAt.getTime() - now.getTime() < DAY_MS;
  const text = left
    ? left.replace(/^še /, '')
    : a.phase === 'LIVE'
      ? 'V teku'
      : upcoming
        ? `Začne ${formatDayMonth(a.startsAt)}`
        : PUBLIC_PHASE_LABEL[a.phase];
  return (
    <span
      className={cn(
        'absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-sm bg-card px-[9px] py-[5px] text-xs font-semibold num',
        hot ? 'text-hot' : a.phase === 'LIVE' ? 'text-link' : 'text-subtle',
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {text}
    </span>
  );
}

const DAY_MS = 24 * 3600 * 1000;

export function AuctionCard({ auction: a, now }: { auction: PublicAuctionSummary; now: Date }) {
  return (
    <article className="group relative flex h-full flex-col rounded-2xl border border-border bg-card p-2 transition-colors hover:border-input">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-placeholder">
        {a.coverPhotoId && (
          // eslint-disable-next-line @next/next/no-img-element -- served via a signed-URL redirect
          <img
            src={publicDocumentUrl(a.coverPhotoId)}
            alt=""
            loading="lazy"
            className="size-full object-cover"
          />
        )}
        <TimeLabel auction={a} now={now} />
      </div>
      <div className="flex flex-1 flex-col px-2 pt-3 pb-1.5">
        <h3 className="text-base leading-snug font-semibold">
          <Link href={`/drazbe/${a.id}`} className="after:absolute after:inset-0">
            {a.title}
          </Link>
        </h3>
        {a.municipality && <p className="mt-0.5 text-[13px] text-subtle">{a.municipality}</p>}
        <p className="mt-3 text-xl font-bold num">{formatEuros(a.startingPriceCents)}</p>
      </div>
    </article>
  );
}
