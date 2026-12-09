import {
  descendingLadder,
  DomainError,
  getBidderPostAuction,
  getLiveState,
  type PublicAuctionDetail,
  publicService,
  registrationService,
} from '@domik/core';
import {
  formatCents,
  formatDateTime,
  LOT_DOCUMENT_KIND_LABEL,
  LOT_TYPE_LABEL,
  LOT_TYPE_SLUG,
  type LotDocumentKind,
  PROPERTY_KIND_LABEL,
} from '@domik/shared';
import { FileText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache, type ReactNode } from 'react';
import { z } from 'zod';
import { BiddingPanel, BidList, type PanelInfo } from '@/components/live/bidding-panel';
import { LiveAuctionProvider } from '@/components/live/live-auction';
import { Gallery } from '@/components/public/gallery';
import { formatArea, publicDocumentUrl, SITE_NAME } from '@/lib/site';
import { serverConfig } from '@/server/config';
import { toLiveStateDto } from '@/server/dto';
import { serviceContext } from '@/server/services';
import { getSessionUser } from '@/server/session';

interface Props {
  params: Promise<{ auctionId: string }>;
}

export const dynamic = 'force-dynamic';

/** One lookup per request, shared by generateMetadata and the page. Null = not public. */
const loadAuction = cache(async (id: string): Promise<PublicAuctionDetail | null> => {
  if (!z.uuid().safeParse(id).success) return null;
  try {
    return await publicService.getPublicAuction(serviceContext(), id);
  } catch (e) {
    if (e instanceof DomainError && e.code === 'NOT_FOUND') return null;
    throw e;
  }
});

/** "Stanovanje" for real estate, else the category ("Vozilo"). */
const kindLabel = (a: PublicAuctionDetail) =>
  a.lotType === 'REAL_ESTATE' ? PROPERTY_KIND_LABEL[a.propertyKind] : LOT_TYPE_LABEL[a.lotType];

const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const quantity = (q: string, unit: string | null) =>
  `${q.replace(/\.?0+$/, '').replace('.', ',')}${unit ? ` ${unit}` : ''}`;
const isoDay = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return `${String(day)}. ${String(m)}. ${String(y)}`;
};

function summaryLine(a: PublicAuctionDetail): string {
  return [
    kindLabel(a),
    a.municipality,
    formatArea(a.areaM2),
    `izklicna cena ${formatCents(a.startingPriceCents)}`,
    `dražba ${formatDateTime(a.startsAt)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await loadAuction((await params).auctionId);
  if (!a) return { title: 'Dražba ne obstaja', robots: { index: false } };
  const description = `${summaryLine(a)}. ${a.lot.description ?? ''}`.trim().slice(0, 300);
  return {
    title: `${a.title} — javna dražba`,
    description,
    alternates: { canonical: `/drazbe/${a.id}` },
    openGraph: {
      type: 'article',
      title: a.title,
      description,
      url: `/drazbe/${a.id}`,
      ...(a.coverPhotoId ? { images: [{ url: publicDocumentUrl(a.coverPhotoId) }] } : {}),
    },
  };
}

function jsonLd(a: PublicAuctionDetail): string {
  // Structured data needs absolute URLs.
  const abs = (path: string): string => new URL(path, serverConfig().APP_URL).toString();
  const data = {
    '@context': 'https://schema.org',
    '@type':
      a.lotType === 'REAL_ESTATE'
        ? 'RealEstateListing'
        : a.lotType === 'VEHICLE'
          ? 'Vehicle'
          : 'Product',
    name: a.title,
    description: a.lot.description ?? summaryLine(a),
    url: abs(`/drazbe/${a.id}`),
    ...(a.publishedAt ? { datePosted: a.publishedAt.toISOString() } : {}),
    ...(a.coverPhotoId ? { image: abs(publicDocumentUrl(a.coverPhotoId)) } : {}),
    offers: {
      '@type': 'Offer',
      price: (Number(a.startingPriceCents) / 100).toFixed(2),
      priceCurrency: 'EUR',
      availabilityStarts: a.startsAt.toISOString(),
    },
  };
  // Escape "<" so the JSON can never close the <script> element.
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="mb-3 text-[22px] font-bold tracking-[-0.4px]">{title}</h2>
      {children}
    </section>
  );
}

function Rows({ children }: { children: ReactNode }) {
  return (
    <dl className="rounded-2xl border border-border bg-card px-5 py-1 text-[15px] [&>div:last-child]:border-b-0">
      {children}
    </dl>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === '' || children === false)
    return null;
  return (
    <div className="flex justify-between gap-4 border-b border-divider py-3.5">
      <dt className="shrink-0 text-subtle">{label}</dt>
      <dd className="text-right whitespace-pre-line">{children}</dd>
    </div>
  );
}

function DocTile({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3.5 text-[15px] font-medium text-ink hover:border-input"
    >
      <FileText className="size-[18px] shrink-0 text-brand" strokeWidth={1.8} aria-hidden />
      <span className="min-w-0 truncate">{children}</span>
    </a>
  );
}

export default async function AuctionDetailPage({ params }: Props) {
  const a = await loadAuction((await params).auctionId);
  if (!a) notFound();

  const ctx = serviceContext();
  const user = await getSessionUser();
  const actor = user ? { userId: user.id, role: user.role } : null;
  const [state, mine] = await Promise.all([
    getLiveState(ctx, a.id, actor),
    actor?.role === 'BIDDER'
      ? registrationService.getMyRegistrationForAuction(ctx, actor, a.id)
      : Promise.resolve(null),
  ]);
  const r = mine?.registration ?? null;
  const post =
    actor && r && a.closedAt !== null && r.status === 'APPROVED'
      ? await getBidderPostAuction(ctx, actor, a.id)
      : null;
  const sale = post?.isBuyer ? post.sale : null;

  const here = `/drazbe/${a.id}`;
  const ladder = a.type === 'DESCENDING' ? descendingLadder(a) : [];
  const panel: PanelInfo = {
    depositCents: a.depositCents.toString(),
    registrationDeadline: a.registrationDeadline.toISOString(),
    registrationOpen: a.phase === 'REGISTRATION_OPEN',
    signedIn: user !== null,
    registerHref: `/drazitelj/drazbe/${a.id}`,
    loginHref: `/prijava?naprej=${encodeURIComponent(here)}`,
    similarHref:
      a.lotType === 'REAL_ESTATE'
        ? `/drazbe?vrsta=${a.propertyKind}`
        : `/drazbe?kategorija=${LOT_TYPE_SLUG[a.lotType]}`,
    registration: r
      ? {
          status: r.status,
          depositStatus: r.depositStatus,
          refundedAt: r.refundedAt?.toISOString() ?? null,
        }
      : null,
    won: sale
      ? {
          priceCents: sale.amounts.priceCents.toString(),
          depositAppliedCents: sale.amounts.depositAppliedCents.toString(),
          dueCents: sale.amounts.totalDueCents.toString(),
          deadline: sale.deadline?.at.toISOString() ?? null,
        }
      : null,
    ladder: ladder.map((l) => ({
      priceCents: l.priceCents.toString(),
      startsAt: l.startsAt.toISOString(),
    })),
    ladderTime:
      (a.stepDurationSec ?? 0) >= 86_400
        ? 'day'
        : (a.stepDurationSec ?? 0) < 60
          ? 'second'
          : 'minute',
  };

  const area = formatArea(a.areaM2);
  const hasBids = state.bidCount > 0 || ['LIVE', 'PREEMPTION', 'ENDED'].includes(state.status);

  return (
    <main className="wrap pt-6 pb-24 num">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(a) }} />

      <Link href="/drazbe" className="text-sm text-subtle hover:text-ink">
        ← Vse dražbe
      </Link>

      <Gallery photoIds={a.photos.map((p) => p.id)} title={a.title} />

      <LiveAuctionProvider initial={toLiveStateDto(state)}>
        <div className="mt-8 grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
          <div className="lg:col-start-1">
            <h1 className="text-[clamp(30px,4vw,44px)] leading-[1.1] font-bold tracking-[-1.2px] text-balance">
              {a.title}
            </h1>
            {a.municipality && <div className="mt-2 text-[17px] text-subtle">{a.municipality}</div>}
          </div>

          {/* Right after the title on phones; a sticky column on desktop. */}
          <div className="lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <BiddingPanel info={panel} />
          </div>

          <div className="flex min-w-0 flex-col gap-10 lg:col-start-1">
            {a.lot.description && (
              <p className="text-[17px] leading-relaxed whitespace-pre-line text-body">
                {a.lot.description}
              </p>
            )}

            <Section title="Podatki">
              <Rows>
                {a.lotType === 'REAL_ESTATE' ? (
                  <>
                    <Row label="Vrsta">{PROPERTY_KIND_LABEL[a.propertyKind]}</Row>
                    <Row label="Površina">{area}</Row>
                    <Row label="Naslov">{a.lot.address}</Row>
                    <Row label="Katastrska občina">{a.lot.cadastralMunicipality}</Row>
                    <Row label="Parcelna številka">{a.lot.parcelNumber}</Row>
                    <Row label="Stavba / del stavbe">
                      {[a.lot.buildingId, a.lot.partId].filter(Boolean).join(' / ')}
                    </Row>
                    <Row label="ID znak">{a.lot.idZnak}</Row>
                    <Row label="Namenska raba">{a.lot.landUse}</Row>
                  </>
                ) : (
                  <>
                    <Row label="Kategorija">{LOT_TYPE_LABEL[a.lotType]}</Row>
                    <Row label={a.lotType === 'VEHICLE' ? 'Znamka' : 'Proizvajalec'}>
                      {a.lot.manufacturer}
                    </Row>
                    <Row label={a.lotType === 'VEHICLE' ? 'Model' : 'Model / tip'}>
                      {a.lot.model}
                    </Row>
                    <Row label="Letnik">{a.lot.manufactureYear}</Row>
                    <Row label="Prevoženi kilometri">
                      {a.lot.mileageKm !== null && `${thousands(a.lot.mileageKm)} km`}
                    </Row>
                    <Row label="Prva registracija">
                      {a.lot.firstRegistration && isoDay(a.lot.firstRegistration)}
                    </Row>
                    <Row label="Številka šasije (VIN)">{a.lot.vin}</Row>
                    <Row label="Serijska številka">{a.lot.serialNumber}</Row>
                    <Row label="Količina">
                      {a.lot.quantity !== null && quantity(a.lot.quantity, a.lot.unit)}
                    </Row>
                    <Row label="Lokacija">{a.lot.storageLocation}</Row>
                  </>
                )}
                <Row label="Ocenjena vrednost">
                  {a.lot.appraisalValueCents !== null && formatCents(a.lot.appraisalValueCents)}
                </Row>
                <Row label="Bremena in omejitve">{a.lot.encumbrancesText}</Row>
                <Row label="Predkupna pravica">{a.preemptionEnabled ? 'Da' : 'Ne'}</Row>
                <Row label="Stečajni dolžnik">{a.case.debtorName}</Row>
                <Row label="Sodišče">{a.case.court}</Row>
                <Row label="Opravilna številka">{a.case.caseNumber}</Row>
                <Row label="Stečajni upravitelj">
                  {a.trustee.firmName ? `${a.trustee.name}, ${a.trustee.firmName}` : a.trustee.name}
                </Row>
                <Row label="Soglasje sodišča k prodaji">{a.courtApprovalRef}</Row>
              </Rows>
            </Section>

            {(a.documents.length > 0 || a.report) && (
              <Section title="Dokumenti">
                <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-2">
                  {a.report && (
                    <DocTile href={publicDocumentUrl(a.report.id)}>Zapisnik o dražbi</DocTile>
                  )}
                  {a.documents.map((d) => (
                    <DocTile key={d.id} href={publicDocumentUrl(d.id)}>
                      {LOT_DOCUMENT_KIND_LABEL[d.kind as LotDocumentKind]}
                    </DocTile>
                  ))}
                </div>
              </Section>
            )}

            {hasBids && (
              <Section title="Ponudbe">
                <div className="rounded-2xl border border-border bg-card py-1">
                  <BidList />
                </div>
              </Section>
            )}

            <Section title="Pravila dražbe" id="pravila">
              <ul className="grid gap-2.5 rounded-2xl border border-border bg-card px-5 py-4 text-[15px] leading-relaxed text-body">
                {a.rules.map((rule) => (
                  <li key={rule} className="flex gap-2.5">
                    <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-input" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[13px] text-subtle">
                Podatki so informativni. Zavezujoče so listine stečajnega postopka in razpis dražbe.{' '}
                {SITE_NAME} ne sprejema plačil – varščina in kupnina se plačata na račun stečajnega
                dolžnika.
              </p>
            </Section>
          </div>
        </div>
      </LiveAuctionProvider>
    </main>
  );
}
