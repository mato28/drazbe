import { lotSpecs } from '@domik/core';
import type { DocumentRow, LotRow } from '@domik/db';
import { LOT_TYPE_LABEL } from '@domik/shared';
import { ImageIcon } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { formatArea } from '@/lib/site';
import { formatEuros } from '@/lib/format';

/** The key facts of an item in one line (address and ID znak for real estate). */
export function lotFacts(lot: LotRow): string {
  const facts =
    lot.type === 'REAL_ESTATE'
      ? [lot.address, formatArea(lot.areaM2), lot.idZnak && `ID znak ${lot.idZnak}`]
      : [lotSpecs(lot)];
  return facts.filter(Boolean).join(' · ');
}

/**
 * The item being sold, shown on its auction: cover photo, category, facts and a way to the item
 * page (data, photos, documents).
 */
export function LotSummary({
  lot,
  documents,
  editable,
}: {
  lot: LotRow;
  documents: DocumentRow[];
  /** The item can still be changed (no published auction). */
  editable: boolean;
}) {
  const photos = documents.filter((d) => d.kind === 'PHOTO' && d.mime.startsWith('image/'));
  const files = documents.length - photos.length;
  const cover = photos[0];
  const facts = lotFacts(lot);

  return (
    <section className="flex flex-wrap items-center gap-4 rounded-3xl border border-border bg-card p-4 sm:p-[18px]">
      <div className="flex aspect-[4/3] w-[112px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-hover">
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- authenticated API image
          <img src={`/api/documents/${cover.id}`} alt="" className="size-full object-cover" />
        ) : (
          <ImageIcon aria-hidden className="size-6 text-subtle" />
        )}
      </div>
      <div className="min-w-[200px] flex-1">
        <div className="text-[13px] font-semibold text-subtle">
          Predmet prodaje · {LOT_TYPE_LABEL[lot.type]}
          {lot.municipality && ` · ${lot.municipality}`}
        </div>
        {facts && <div className="mt-1 text-[15px] font-medium">{facts}</div>}
        <div className="mt-1 text-sm text-subtle">
          {photos.length === 0 ? 'Brez fotografij' : `Fotografije: ${String(photos.length)}`} ·{' '}
          {files === 0 ? 'brez dokumentov' : `dokumenti: ${String(files)}`}
          {lot.appraisalValueCents !== null &&
            ` · ocenjena vrednost ${formatEuros(lot.appraisalValueCents)}`}
        </div>
      </div>
      <Button asChild variant="outline">
        <Link href={`/upravitelj/predmeti/${lot.id}`}>
          {editable ? 'Uredi predmet' : 'Odpri predmet'}
        </Link>
      </Button>
    </section>
  );
}
