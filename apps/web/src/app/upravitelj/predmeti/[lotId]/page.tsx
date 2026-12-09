import { auctionService, lotService, OPEN_STATUSES } from '@domik/core';
import { AUCTION_TYPE_LABEL, LOT_DOCUMENT_KIND_LABEL, lotDocumentKindsFor } from '@domik/shared';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DocumentManager } from '@/components/documents/document-manager';
import { DataTable, Td, TitleCell } from '@/components/trustee/data-table';
import { LotForm } from '@/components/trustee/lot-form';
import { FormCard, PageHeader } from '@/components/trustee/page-header';
import { AuctionStatusBadge } from '@/components/trustee/status-badge';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatDayMonth, formatEuros } from '@/lib/format';
import { toDocumentDto, toLotDto } from '@/server/dto';
import { serviceContext } from '@/server/services';
import { load, pageId, trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Predmet prodaje' };

export default async function LotPage({ params }: { params: Promise<{ lotId: string }> }) {
  const actor = await trusteeActor();
  const lotId = await pageId(params, 'lotId');
  const {
    lot,
    case: c,
    documents,
    auctions,
    locked,
  } = await load(() => lotService.getLot(serviceContext(), actor, lotId));
  const sold = auctions.some((a) => a.status === 'ENDED');
  const hasOpenAuction = auctions.some((a) => OPEN_STATUSES.includes(a.status));
  const photos = documents.filter((d) => d.kind === 'PHOTO' && d.mime.startsWith('image/'));
  const newAuction = `/upravitelj/predmeti/${lot.id}/drazbe/nova`;

  return (
    <>
      <PageHeader
        title={lot.title}
        back={{ href: `/upravitelj/postopki/${c.id}`, label: c.debtorName }}
        actions={
          !sold &&
          !hasOpenAuction && (
            <Button asChild>
              <Link href={newAuction}>
                <Plus aria-hidden />
                Nova dražba
              </Link>
            </Button>
          )
        }
      />
      <div className="grid max-w-[820px] gap-4">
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

        {photos.length > 0 && (
          <FormCard n={2} title="Fotografije">
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {photos.map((p, i) => (
                <li
                  key={p.id}
                  className="relative aspect-[4/3] overflow-hidden rounded-lg bg-hover"
                >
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
          </FormCard>
        )}

        <FormCard n={photos.length > 0 ? 3 : 2} title="Dokumenti">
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
      </div>

      <h2 className="mt-9 mb-3 text-xl font-bold tracking-[-0.4px]">Dražbe</h2>
      {auctions.length === 0 ? (
        <p className="text-subtle">Za ta predmet še ni dražbe.</p>
      ) : (
        <DataTable
          columns={[
            { label: 'Dražba' },
            { label: 'Status' },
            { label: 'Izklicna cena', align: 'right' },
            { label: 'Začetek', align: 'right' },
          ]}
        >
          {auctions.map((a) => (
            <tr key={a.id}>
              <Td>
                <TitleCell
                  href={`/upravitelj/drazbe/${a.id}`}
                  title={AUCTION_TYPE_LABEL[a.type]}
                  sub={`št. ${a.number}`}
                />
              </Td>
              <Td>
                <AuctionStatusBadge status={a.status} />
              </Td>
              <Td align="right" className="font-semibold whitespace-nowrap">
                {formatEuros(a.startingPriceCents)}
              </Td>
              <Td align="right" className="whitespace-nowrap text-subtle">
                {formatDayMonth(a.startsAt)}
              </Td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}
