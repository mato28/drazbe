import { auctionService, lotService, OPEN_STATUSES } from '@domik/core';
import {
  AUCTION_TYPE_LABEL,
  LOT_DOCUMENT_KIND_LABEL,
  LOT_TYPE_LABEL,
  lotDocumentKindsFor,
} from '@domik/shared';
import { ArrowRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DocumentManager } from '@/components/documents/document-manager';
import { LotForm } from '@/components/trustee/lot-form';
import { NEW_AUCTION_FLAG, NewAuctionSteps } from '@/components/trustee/new-auction-steps';
import { FormCard, PageHeader } from '@/components/trustee/page-header';
import { AuctionStatusBadge } from '@/components/trustee/status-badge';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatDayMonth, formatEuros } from '@/lib/format';
import { toDocumentDto, toLotDto } from '@/server/dto';
import { serviceContext } from '@/server/services';
import { load, pageId, trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Predmet prodaje' };

type Loaded = Awaited<ReturnType<typeof lotService.getLot>>;

/** Top card: where the item stands and the one next step. */
function AuctionCard({ lot, auctions }: Pick<Loaded, 'lot' | 'auctions'>) {
  const sorted = [...auctions].sort((a, b) => b.number - a.number);
  const latest = sorted[0];
  const open = sorted.find((a) => OPEN_STATUSES.includes(a.status));
  const sold = sorted.find((a) => a.status === 'ENDED');
  const current = open ?? sold;
  const newAuction = `/upravitelj/predmeti/${lot.id}/drazbe/nova`;
  const earlier = sorted.filter((a) => a.id !== current?.id);

  return (
    <section className="rounded-3xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-subtle">Dražba</div>
          {current ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <AuctionStatusBadge status={current.status} />
              <span className="font-semibold">
                {AUCTION_TYPE_LABEL[current.type]} · št. {current.number}
              </span>
              <span className="text-subtle">
                {formatEuros(current.startingPriceCents)} · začetek{' '}
                {formatDayMonth(current.startsAt)}
              </span>
            </div>
          ) : (
            <p className="mt-1 text-[17px] font-semibold">
              {latest
                ? `Zadnja dražba (št. ${String(latest.number)}) ni uspela.`
                : 'Za ta predmet še ni dražbe.'}
            </p>
          )}
        </div>
        {current ? (
          <Button asChild variant={current.status === 'DRAFT' ? 'default' : 'outline'}>
            <Link href={`/upravitelj/drazbe/${current.id}`}>
              {current.status === 'DRAFT' ? 'Dokončaj dražbo' : 'Odpri dražbo'}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        ) : (
          <Button asChild>
            <Link href={newAuction}>
              <Plus aria-hidden />
              {latest ? 'Ponovi dražbo' : 'Ustvari dražbo'}
            </Link>
          </Button>
        )}
      </div>
      {earlier.length > 0 && (
        <div className="mt-4 border-t border-divider pt-3">
          <div className="mb-1 text-[13px] font-semibold text-subtle">Prejšnje dražbe</div>
          <ul className="divide-y divide-divider">
            {earlier.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <Link href={`/upravitelj/drazbe/${a.id}`} className="font-semibold hover:text-link">
                  št. {a.number}
                </Link>
                <AuctionStatusBadge status={a.status} />
                <span className="text-subtle">
                  {formatEuros(a.startingPriceCents)} · {formatDayMonth(a.startsAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default async function LotPage({
  params,
  searchParams,
}: {
  params: Promise<{ lotId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await trusteeActor();
  const lotId = await pageId(params, 'lotId');
  const guided = (await searchParams)[NEW_AUCTION_FLAG] !== undefined;
  const {
    lot,
    case: c,
    documents,
    auctions,
    locked,
  } = await load(() => lotService.getLot(serviceContext(), actor, lotId));
  const photos = documents.filter((d) => d.kind === 'PHOTO' && d.mime.startsWith('image/'));
  const back = { href: `/upravitelj/postopki/${c.id}`, label: c.debtorName };

  const documentsCard = (n?: number) => (
    <FormCard {...(n === undefined ? {} : { n })} title="Fotografije in dokumenti">
      {photos.length > 0 && (
        <ul className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {photos.map((p, i) => (
            <li key={p.id} className="relative aspect-[4/3] overflow-hidden rounded-lg bg-hover">
              {/* eslint-disable-next-line @next/next/no-img-element -- authenticated API image */}
              <img
                src={`/api/documents/${p.id}`}
                alt={p.filename}
                className="size-full object-cover"
              />
              {i === 0 && (
                <span className="absolute top-2 left-2 rounded-[6px] bg-ink px-2 py-1 text-xs font-semibold text-white">
                  Naslovna
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <DocumentManager
        uploadUrl={`/api/lots/${lot.id}/documents`}
        kinds={lotDocumentKindsFor(lot.type).map((k) => ({
          value: k,
          label: LOT_DOCUMENT_KIND_LABEL[k],
        }))}
        documents={documents.map(toDocumentDto)}
        locked={locked}
        note="Dokumenti in fotografije bodo z objavo dražbe javno dostopni. Ne nalagajte dokumentov z osebnimi podatki, ki niso namenjeni objavi."
      />
    </FormCard>
  );

  // Step 2 of "Nova dražba": only photos and documents, then on to the terms.
  if (guided) {
    return (
      <>
        <PageHeader title="Nova dražba" subtitle={lot.title} back={back} />
        <NewAuctionSteps current={2} />
        <div className="grid max-w-[820px] gap-4">
          {documentsCard()}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href={`/upravitelj/predmeti/${lot.id}`}
              className="text-sm font-semibold text-subtle hover:text-ink"
            >
              Uredi podatke o predmetu
            </Link>
            <Button asChild size="lg">
              <Link href={`/upravitelj/predmeti/${lot.id}/drazbe/nova?${NEW_AUCTION_FLAG}`}>
                Naprej: pogoji dražbe
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={lot.title}
        subtitle={[LOT_TYPE_LABEL[lot.type], lot.municipality].filter(Boolean).join(' · ')}
        back={back}
      />
      <div className="grid max-w-[820px] gap-4">
        <AuctionCard lot={lot} auctions={auctions} />
        {locked && (
          <Alert variant="warning">
            Predmeta prodaje in dokumentov ni mogoče spreminjati, ker je zanj objavljena dražba.
          </Alert>
        )}
        {lot.isAgricultural && (
          <Alert variant="warning">{auctionService.AGRICULTURAL_NOT_SUPPORTED}</Alert>
        )}

        <FormCard n={1} title="Predmet prodaje">
          <LotForm caseId={c.id} initial={toLotDto(lot)} disabled={locked} />
        </FormCard>
        {documentsCard(2)}
      </div>
    </>
  );
}
