import { type PublicAuctionSummary } from '@domik/core';
import { PUBLIC_PHASE_LABEL } from '@domik/shared';
import Link from 'next/link';
import { formatDayMonth, formatEuros } from '@/lib/format';
import { publicDocumentUrl } from '@/lib/site';
import { cn } from '@/lib/utils';

/** Small white label on the photo: "V teku" (accent) or "Začne 15. 12." (grey). */
function TimeLabel({ auction: a }: { auction: PublicAuctionSummary }) {
  const live = a.phase === 'LIVE';
  const upcoming = a.phase === 'REGISTRATION_OPEN' || a.phase === 'REGISTRATION_CLOSED';
  const text = live
    ? 'V teku'
    : upcoming
      ? `Začne ${formatDayMonth(a.startsAt)}`
      : PUBLIC_PHASE_LABEL[a.phase];
  return (
    <span
      className={cn(
        'absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-sm bg-card px-[9px] py-[5px] text-xs font-semibold',
        live ? 'text-link' : 'text-subtle',
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {text}
    </span>
  );
}

export function AuctionCard({ auction: a }: { auction: PublicAuctionSummary }) {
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
        <TimeLabel auction={a} />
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
