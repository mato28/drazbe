import {
  auctionService,
  lotService,
  type BidTimestampCheck,
  descendingSchedule,
  formatIban,
  getAuctionOutcome,
  getTrusteePostAuction,
  registrationService,
} from '@domik/core';
import {
  AUCTION_TYPE_LABEL,
  BID_KIND_LABEL,
  DEPOSIT_STATUS_LABEL,
  IDENTITY_STATUS_LABEL,
  REGISTRATION_STATUS_LABEL,
  formatCents,
  formatDateTime,
  SALE_STATUS_LABEL,
} from '@domik/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { RefundPanel } from '@/components/post-auction/refund-panel';
import { SignatureCheckView } from '@/components/post-auction/signature-check';
import { TrusteeSalePanel } from '@/components/post-auction/trustee-sale-panel';
import { AuctionActions } from '@/components/trustee/auction-actions';
import { DepositConfirmButton } from '@/components/trustee/deposit-confirm';
import { LotSummary } from '@/components/trustee/lot-summary';
import { Badge } from '@/components/ui/badge';
import { DataTable, Td } from '@/components/trustee/data-table';
import { AuctionStatusBadge } from '@/components/trustee/status-badge';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Pill } from '@/components/ui/pill';
import { TabsNav } from '@/components/ui/tabs-nav';
import { formatEuros, formatTimeLeft } from '@/lib/format';
import { cn } from '@/lib/utils';
import { serviceContext } from '@/server/services';
import { load, pageId, trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Dražba' };

const ACTION_LABEL: Record<string, string> = {
  'auction.created': 'Osnutek ustvarjen',
  'auction.updated': 'Osnutek spremenjen',
  'auction.published': 'Dražba objavljena',
  'auction.cancelled': 'Dražba preklicana',
  'auction.stopped': 'Dražba ustavljena',
  'auction.registration_closed': 'Rok za prijave potekel',
  'auction.started': 'Začetek dražbe',
  'auction.price_step': 'Znižanje cene',
  'auction.preemption_opened': 'Začetek faze predkupne pravice',
  'auction.awarded': 'Konec dražbe – izbran najugodnejši dražitelj',
  'auction.unsuccessful': 'Dražba neuspešna',
  'auction.settled': 'Obdelava po koncu dražbe (varščine, obvestila)',
  'bid.bid': 'Ponudba',
  'bid.accept': 'Sprejem cene',
  'bid.preemption_match': 'Uveljavitev predkupne pravice',
  'deposit.refund_order_created': 'Pripravljen nalog za vračilo varščin',
};

const CLOSED = ['ENDED', 'UNSUCCESSFUL', 'CANCELLED'];
const HAS_OUTCOME = ['LIVE', 'PREEMPTION', ...CLOSED];
const LIVE_ROOM = ['REGISTRATION_CLOSED', 'LIVE', 'PREEMPTION', 'ENDED'];

const docHref = (id: string) => `/api/documents/${id}`;

function DocLink({ id, children }: { id: string; children: ReactNode }) {
  return (
    <a
      href={docHref(id)}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-link hover:underline"
    >
      {children}
    </a>
  );
}

function amountOf(after: unknown): string | null {
  if (after && typeof after === 'object' && 'amountCents' in after) {
    return typeof after.amountCents === 'string' ? formatCents(after.amountCents) : null;
  }
  return null;
}

function duration(sec: number): string {
  if (sec < 60) return `${sec} s`;
  const min = sec / 60;
  return Number.isInteger(min) ? `${min} min` : `${sec} s`;
}

function TimestampBadge({ timestamps }: { timestamps: BidTimestampCheck[] }) {
  const count = (status: BidTimestampCheck['status']) =>
    timestamps.filter((t) => t.status === status).length;
  const [valid, pending, invalid] = [count('VALID'), count('PENDING'), count('INVALID')];
  if (invalid > 0) {
    return <Badge variant="destructive">Neveljavni žigi: {invalid} – preverite takoj</Badge>;
  }
  if (pending > 0) {
    return (
      <Badge variant="warning">
        Žigosanih {valid} od {timestamps.length} (čaka {pending})
      </Badge>
    );
  }
  return <Badge variant="success">Vse ponudbe ({valid}) imajo veljaven časovni žig</Badge>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-2.5 text-[15px] sm:grid-cols-[minmax(0,13rem)_1fr] sm:gap-3">
      <dt className="text-subtle">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function reasonOf(after: unknown): string | null {
  if (after && typeof after === 'object' && 'reason' in after && typeof after.reason === 'string') {
    return after.reason;
  }
  return null;
}

function Card({
  title,
  sub,
  className,
  children,
}: {
  title: string;
  sub?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn('rounded-3xl border border-border bg-card p-5 sm:p-[22px]', className)}>
      <h2 className="text-[19px] font-bold tracking-[-0.3px]">{title}</h2>
      {sub && <p className="mt-1 text-[15px] text-subtle">{sub}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const TABS = ['pregled', 'drazitelji', 'ponudbe', 'dokumenti'] as const;
type Tab = (typeof TABS)[number];
const FILTERS = ['cakajo', 'potrjene', 'vse'] as const;
type Filter = (typeof FILTERS)[number];

export default async function AuctionPage({
  params,
  searchParams,
}: {
  params: Promise<{ auctionId: string }>;
  searchParams: Promise<{ zavihek?: string; filter?: string }>;
}) {
  const actor = await trusteeActor();
  const auctionId = await pageId(params, 'auctionId');
  const query = await searchParams;
  const ctx = serviceContext();
  const {
    auction: a,
    lot,
    case: c,
    history,
  } = await load(() => auctionService.getAuction(ctx, actor, auctionId));
  // Independent reads: run them together rather than one after another.
  const [registrations, outcome, post, lotDetail] = await Promise.all([
    a.status === 'DRAFT' ? [] : registrationService.listAuctionRegistrations(ctx, actor, auctionId),
    HAS_OUTCOME.includes(a.status) ? getAuctionOutcome(ctx, actor, auctionId) : null,
    a.settledAt ? getTrusteePostAuction(ctx, actor, auctionId) : null,
    lotService.getLot(ctx, actor, lot.id),
  ]);
  const schedule = descendingSchedule(auctionService.configOf(a));
  const sale = post?.sale ?? null;
  const now = new Date();
  const ascendingPhase = a.type === 'ASCENDING' || a.switchToAscendingOnAccept;
  const running = a.status === 'LIVE' || a.status === 'PREEMPTION';

  const base = `/upravitelj/drazbe/${a.id}`;
  const registrationOpen = a.status === 'PUBLISHED' || a.status === 'REGISTRATION_CLOSED';
  const canConfirmDeposit = (r: { status: string; depositStatus: string }) =>
    registrationOpen && r.status !== 'REJECTED' && r.depositStatus === 'PENDING';
  const tab: Tab =
    a.status !== 'DRAFT' && TABS.includes(query.zavihek as Tab)
      ? (query.zavihek as Tab)
      : 'pregled';
  const waiting = registrations.filter((r) => r.registration.status === 'PENDING');
  const approved = registrations.filter((r) => r.registration.status === 'APPROVED');
  const filter: Filter = FILTERS.includes(query.filter as Filter)
    ? (query.filter as Filter)
    : waiting.length > 0
      ? 'cakajo'
      : 'vse';
  const shown = filter === 'cakajo' ? waiting : filter === 'potrjene' ? approved : registrations;
  const lastBid = outcome?.bids.at(-1) ?? null;
  const timeLeft = running && a.endsAt ? formatTimeLeft(a.endsAt, now) : null;

  return (
    <>
      <Link
        href={`/upravitelj/postopki/${c.id}`}
        className="flex w-fit items-center gap-1 text-sm font-medium text-subtle hover:text-ink"
      >
        ← {c.debtorName}
      </Link>
      <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="text-[13px] text-subtle">
            Dražba št. {a.number} · {AUCTION_TYPE_LABEL[a.type]}
          </div>
          <h1 className="mt-1 text-[clamp(26px,4vw,30px)] leading-tight font-bold tracking-[-0.9px]">
            {lot.title}
          </h1>
        </div>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3 sm:text-right">
          {running && outcome ? (
            <>
              <div>
                <div className="text-xs text-subtle">
                  {a.status === 'PREEMPTION' ? 'Najvišja ponudba' : 'Trenutna cena'}
                </div>
                <div className="text-[22px] font-bold">
                  {outcome.priceCents !== null ? formatEuros(outcome.priceCents) : '–'}
                </div>
              </div>
              {timeLeft && (
                <div>
                  <div className="text-xs text-subtle">Do konca</div>
                  <div className="text-[22px] font-bold text-hot">
                    {timeLeft.replace(/^še /, '')}
                  </div>
                </div>
              )}
            </>
          ) : (
            <AuctionStatusBadge status={a.status} />
          )}
          {a.status === 'DRAFT' ? (
            <Button asChild variant="outline">
              <Link href={`${base}/uredi`}>Uredi osnutek</Link>
            </Button>
          ) : (
            LIVE_ROOM.includes(a.status) && (
              <Button asChild variant="outline">
                <Link href={`/drazbe/${a.id}`}>Dražba v živo</Link>
              </Button>
            )
          )}
        </div>
      </div>

      {a.status !== 'DRAFT' && (
        <TabsNav
          className="mt-6"
          current={tab}
          tabs={[
            { key: 'pregled', href: base, label: 'Pregled' },
            {
              key: 'drazitelji',
              href: `${base}?zavihek=drazitelji`,
              label: (
                <>
                  Dražitelji
                  {waiting.length > 0 && (
                    <span className="ml-1.5 rounded-full bg-warning-bg px-2 py-0.5 text-xs font-semibold text-warning">
                      {waiting.length}
                    </span>
                  )}
                </>
              ),
            },
            { key: 'ponudbe', href: `${base}?zavihek=ponudbe`, label: 'Ponudbe' },
            { key: 'dokumenti', href: `${base}?zavihek=dokumenti`, label: 'Dokumenti' },
          ]}
        />
      )}

      <div className="mt-5 grid gap-4">
        {tab === 'pregled' && (
          <>
            {a.closedReason && (
              <Alert variant={a.status === 'CANCELLED' ? 'destructive' : 'warning'}>
                <span className="font-medium">Razlog:</span> {a.closedReason}
                {a.closedAt && <span> ({formatDateTime(a.closedAt)})</span>}
              </Alert>
            )}

            <AuctionActions
              auctionId={a.id}
              status={a.status}
              publishBlockedReason={
                lot.isAgricultural ? auctionService.AGRICULTURAL_NOT_SUPPORTED : null
              }
            />

            <LotSummary lot={lot} documents={lotDetail.documents} editable={!lotDetail.locked} />

            {outcome && (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <div className="grid gap-4">
                  <Card title={outcome.status === 'ENDED' ? 'Najvišja ponudba' : 'Trenutno vodi'}>
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <div className="text-base font-medium">{outcome.leader?.name ?? '—'}</div>
                        {outcome.leader && (
                          <div className="mt-0.5 text-[13px] text-subtle">
                            {outcome.leader.pseudonym}
                            {lastBid && ` · ${formatDateTime(lastBid.serverTime)}`}
                          </div>
                        )}
                      </div>
                      <div className="text-[28px] font-bold tracking-[-0.6px]">
                        {outcome.priceCents !== null ? formatEuros(outcome.priceCents) : '—'}
                      </div>
                    </div>
                    {outcome.closedAt && (
                      <div className="mt-3 border-t border-divider pt-3 text-[13px] text-subtle">
                        Zaključek {formatDateTime(outcome.closedAt)}
                      </div>
                    )}
                  </Card>

                  {sale && (
                    <Card title="Prodaja">
                      <dl className="mb-3 divide-y divide-divider">
                        <Row label="Stanje">
                          <Badge
                            variant={
                              sale.sale.status === 'DEFAULTED'
                                ? 'destructive'
                                : sale.sale.status === 'REGISTERED' ||
                                    sale.sale.status === 'HANDED_OVER'
                                  ? 'success'
                                  : 'secondary'
                            }
                          >
                            {SALE_STATUS_LABEL[sale.sale.status]}
                          </Badge>
                          {sale.sale.signedOnPaper && (
                            <span className="ml-2 text-subtle">podpisano na papirju</span>
                          )}
                        </Row>
                        <Row label="Kupec">
                          {sale.buyerName}
                          <div className="text-xs text-subtle">
                            podpisnik (ime v kvalificiranem potrdilu): {sale.buyerSignerName}
                          </div>
                        </Row>
                        <Row label="Kupnina">{formatCents(sale.amounts.priceCents)}</Row>
                        <Row label="Všteta varščina">
                          {formatCents(sale.amounts.depositAppliedCents)}
                        </Row>
                        <Row label="Doplačilo are">
                          {formatCents(sale.amounts.downPaymentDueCents)}
                        </Row>
                        <Row label="Preostanek kupnine">
                          {formatCents(sale.amounts.remainderCents)}
                        </Row>
                        {sale.deadline && (
                          <Row label="Naslednji rok">
                            <span
                              className={sale.deadline.at < now ? 'font-medium text-danger' : ''}
                            >
                              {sale.deadline.task} do {formatDateTime(sale.deadline.at)}
                              {sale.deadline.at < now && ' – rok je potekel'}
                            </span>
                          </Row>
                        )}
                        {sale.sale.contractSignedAt && (
                          <Row label="Pogodba sklenjena">
                            {formatDateTime(sale.sale.contractSignedAt)}
                          </Row>
                        )}
                        {sale.sale.downPaymentPaidAt && (
                          <Row label="Ara plačana">
                            {formatDateTime(sale.sale.downPaymentPaidAt)}
                          </Row>
                        )}
                        {sale.sale.pricePaidAt && (
                          <Row label="Kupnina plačana">{formatDateTime(sale.sale.pricePaidAt)}</Row>
                        )}
                        {sale.sale.transferProposedAt && (
                          <Row label="Predlog za sklep o izročitvi">
                            {formatDateTime(sale.sale.transferProposedAt)}
                          </Row>
                        )}
                        {sale.sale.transferOrderIssuedAt && (
                          <Row label="Sklep o izročitvi">
                            {sale.sale.transferOrderRef} ·{' '}
                            {formatDateTime(sale.sale.transferOrderIssuedAt)}
                          </Row>
                        )}
                        {sale.sale.registeredAt && (
                          <Row label="Vpis v zemljiško knjigo">
                            {sale.sale.registrationRef} · {formatDateTime(sale.sale.registeredAt)}
                          </Row>
                        )}
                        {sale.sale.handedOverAt && (
                          <Row label="Izročeno kupcu">{formatDateTime(sale.sale.handedOverAt)}</Row>
                        )}
                        {sale.sale.defaultReason && (
                          <Row label="Neizpolnitev">{sale.sale.defaultReason}</Row>
                        )}
                        {sale.contract && (
                          <Row label="Pogodba (nepodpisana)">
                            <DocLink id={sale.contract.id}>{sale.contract.filename}</DocLink>
                          </Row>
                        )}
                        {sale.buyerSigned && (
                          <Row label="Podpisal kupec">
                            <div className="grid gap-2">
                              <DocLink id={sale.buyerSigned.id}>
                                {sale.buyerSigned.filename}
                              </DocLink>
                              {sale.buyerSignatureCheck && (
                                <SignatureCheckView check={sale.buyerSignatureCheck} />
                              )}
                            </div>
                          </Row>
                        )}
                        {sale.signed && (
                          <Row
                            label={
                              sale.sale.signedOnPaper
                                ? 'Sken podpisane pogodbe'
                                : 'Podpisana pogodba'
                            }
                          >
                            <div className="grid gap-2">
                              <DocLink id={sale.signed.id}>{sale.signed.filename}</DocLink>
                              {sale.signedCheck && <SignatureCheckView check={sale.signedCheck} />}
                            </div>
                          </Row>
                        )}
                      </dl>
                      <TrusteeSalePanel
                        auctionId={a.id}
                        status={sale.sale.status}
                        hasContract={sale.contract !== null}
                        buyerSigned={sale.buyerSigned !== null}
                        downPaymentCents={sale.sale.downPaymentCents.toString()}
                        downPaymentDays={sale.sale.downPaymentDays}
                        priceDays={sale.sale.priceDays}
                        nextSteps={sale.nextSteps}
                        canDeclareDefault={sale.deadline !== null && sale.deadline.at <= now}
                      />
                    </Card>
                  )}
                </div>

                <div className="grid gap-4">
                  {post && post.deposits.length > 0 && (
                    <Card
                      title="Vračilo varščin"
                      sub={`${post.deposits.length} ${post.deposits.length === 1 ? 'dražitelj' : 'dražiteljev'} · zmagovalčeva varščina se všteje v kupnino`}
                    >
                      <RefundPanel
                        auctionId={a.id}
                        rows={post.deposits.map((d) => ({
                          registrationId: d.registrationId,
                          pseudonym: d.pseudonym,
                          name: d.name,
                          depositStatus: d.depositStatus,
                          refundIban: d.refundIban,
                          inOrder: d.refundOrderDocId !== null,
                          refundedAt: d.refundedAt?.toISOString() ?? null,
                        }))}
                      />
                    </Card>
                  )}

                  <Card title="Zapisnik o dražbi" sub="Pripravljen samodejno iz vseh ponudb.">
                    <dl className="divide-y divide-divider">
                      <Row label="Celovitost dnevnika ponudb">
                        {outcome.verification.valid && outcome.verification.priceConsistent ? (
                          <Badge variant="success">
                            Veriga zgoščenih vrednosti je nespremenjena
                          </Badge>
                        ) : (
                          <Badge variant="destructive">
                            Napaka v verigi ponudb – preverite takoj
                          </Badge>
                        )}
                      </Row>
                      {outcome.verification.timestamps.length > 0 && (
                        <Row label="Časovni žigi (TSA)">
                          <TimestampBadge timestamps={outcome.verification.timestamps} />
                        </Row>
                      )}
                      {post && (
                        <Row label="Zapisnik">
                          {post.reports.full ? (
                            <span className="grid gap-1">
                              <DocLink id={post.reports.full.id}>Zapisnik (z identitetami)</DocLink>
                              {post.reports.public && (
                                <DocLink id={post.reports.public.id}>
                                  Javna različica (brez identitet)
                                </DocLink>
                              )}
                              <span className="font-mono text-xs break-all text-subtle">
                                SHA-256 {post.reports.full.sha256}
                              </span>
                            </span>
                          ) : (
                            <span className="text-subtle">Zapisnik se pripravlja …</span>
                          )}
                        </Row>
                      )}
                    </dl>
                    {post?.reports.full && (
                      <Button asChild variant="outline" className="mt-3">
                        <a href={docHref(post.reports.full.id)} target="_blank" rel="noreferrer">
                          Odpri zapisnik
                        </a>
                      </Button>
                    )}
                  </Card>
                </div>
              </div>
            )}

            <Card title="Parametri dražbe">
              <dl className="divide-y divide-divider">
                <Row label="Številka dražbe">{a.number}</Row>
                <Row label="Izklicna cena">{formatCents(a.startingPriceCents)}</Row>
                {a.type === 'DESCENDING' && (
                  <>
                    <Row label="Najnižja cena">
                      {a.floorPriceCents !== null && formatCents(a.floorPriceCents)}
                    </Row>
                    <Row label="Korak zniževanja">
                      {a.priceDecrementCents !== null && formatCents(a.priceDecrementCents)}
                      {a.stepDurationSec !== null && ` vsakih ${duration(a.stepDurationSec)}`}
                    </Row>
                    {schedule && (
                      <Row label="Potek zniževanja">
                        {schedule.steps} cenovnih stopenj; brez sprejema se dražba konča{' '}
                        {formatDateTime(schedule.endsAt)}
                      </Row>
                    )}
                    <Row label="Po prvem sprejemu cene">
                      {a.switchToAscendingOnAccept
                        ? 'Dražba se nadaljuje z zviševanjem'
                        : 'Dražba je končana'}
                    </Row>
                  </>
                )}
                {ascendingPhase && (
                  <Row label="Korak draženja">
                    {a.bidIncrementCents !== null && formatCents(a.bidIncrementCents)}
                  </Row>
                )}
                <Row label="Varščina">{formatCents(a.depositCents)}</Row>
                <Row label="Rok za prijavo in varščino">
                  {formatDateTime(a.registrationDeadline)}
                </Row>
                <Row label="Začetek dražbe">{formatDateTime(a.startsAt)}</Row>
                {a.endsAt && <Row label="Konec dražbe">{formatDateTime(a.endsAt)}</Row>}
                {ascendingPhase && (
                  <Row label="Podaljševanje">
                    {a.extensionWindowSec === 0
                      ? 'Brez podaljševanja'
                      : `Ponudba v zadnjih ${duration(a.extensionWindowSec)} podaljša dražbo za ${duration(a.extensionSec)}`}
                  </Row>
                )}
                <Row label="Predkupna pravica">
                  {a.preemptionEnabled
                    ? `Da, rok za uveljavitev ${duration(a.preemptionWindowSec)}`
                    : 'Ne'}
                </Row>
                <Row label="Soglasje sodišča k prodaji">
                  {a.courtApprovalRef ?? <span className="text-danger">Ni vneseno</span>}
                </Row>
                <Row label="Račun za varščino in kupnino">
                  {formatIban(c.estateIban)} · {c.estateBank}
                </Row>
                {a.publishedAt && <Row label="Objavljeno">{formatDateTime(a.publishedAt)}</Row>}
              </dl>
            </Card>

            <Card title="Revizijska sled">
              <ol className="divide-y divide-divider">
                {history.map((entry) => {
                  const reason = reasonOf(entry.after);
                  const amount = entry.action.startsWith('bid.') ? amountOf(entry.after) : null;
                  return (
                    <li key={entry.id.toString()} className="py-2.5 text-[15px]">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-medium">
                          {ACTION_LABEL[entry.action] ?? entry.action}
                          {amount && <span className="font-normal"> · {amount}</span>}
                        </span>
                        <span className="text-sm text-subtle">{formatDateTime(entry.at)}</span>
                      </div>
                      {reason && <div className="text-sm text-subtle">Razlog: {reason}</div>}
                    </li>
                  );
                })}
              </ol>
            </Card>
          </>
        )}

        {tab === 'drazitelji' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1 rounded-lg bg-divider p-1">
                {(
                  [
                    ['cakajo', 'Čakajo', waiting.length],
                    ['potrjene', 'Potrjene', approved.length],
                    ['vse', 'Vse', registrations.length],
                  ] as const
                ).map(([key, label, n]) => (
                  <Link
                    key={key}
                    href={`${base}?zavihek=drazitelji&filter=${key}`}
                    scroll={false}
                    aria-current={filter === key ? 'true' : undefined}
                    className={cn(
                      'rounded-[9px] px-3.5 py-2 text-sm font-medium text-ink-2',
                      filter === key && 'bg-card font-semibold text-ink shadow-segment',
                    )}
                  >
                    {label} <span className="text-subtle">{n}</span>
                  </Link>
                ))}
              </div>
              <span className="text-sm text-subtle">
                Račun stečajnega dolžnika: {formatIban(c.estateIban)}
              </span>
            </div>
            {shown.length === 0 ? (
              <p className="text-subtle">
                {registrations.length === 0
                  ? 'Na dražbo se še ni prijavil noben dražitelj.'
                  : 'Ni prijav s tem stanjem.'}
              </p>
            ) : (
              <DataTable
                columns={[
                  { label: 'Dražitelj' },
                  { label: 'Referenca' },
                  { label: 'Varščina', align: 'right' },
                  { label: 'Dokumenti', align: 'center' },
                  { label: 'Status' },
                  { label: '' },
                ]}
              >
                {shown.map(({ registration: r, bidder }) => (
                  <tr key={r.id}>
                    <Td>
                      <div className="font-semibold">
                        {bidder.type === 'COMPANY' && bidder.companyName
                          ? bidder.companyName
                          : bidder.fullName}
                      </div>
                      <div className="mt-0.5 text-[13px] text-subtle">
                        {r.pseudonym} · identiteta{' '}
                        {IDENTITY_STATUS_LABEL[bidder.status].toLowerCase()}
                        {r.isPreemptionHolder
                          ? ` · predkupni upravičenec (${String(r.preemptionRank)})`
                          : r.preemptionClaimed && ' · navaja predkupno pravico'}
                      </div>
                    </Td>
                    <Td className="font-mono text-sm whitespace-nowrap">{r.paymentReference}</Td>
                    <Td align="right" className="whitespace-nowrap">
                      <div className="font-semibold">{formatEuros(a.depositCents)}</div>
                      <div className="text-[13px] text-subtle">
                        {DEPOSIT_STATUS_LABEL[r.depositStatus]}
                      </div>
                    </Td>
                    <Td align="center">{r.statementSignedDocId ? '1/1' : '0/1'}</Td>
                    <Td>
                      {r.status === 'PENDING' && !r.statementSignedDocId ? (
                        <Pill tone="neutral">Čaka na podpis</Pill>
                      ) : (
                        <Pill
                          tone={
                            r.status === 'APPROVED'
                              ? 'success'
                              : r.status === 'REJECTED'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {REGISTRATION_STATUS_LABEL[r.status]}
                        </Pill>
                      )}
                    </Td>
                    <Td align="right">
                      <div className="flex justify-end gap-2">
                        <Button
                          asChild
                          size="sm"
                          variant={
                            r.status === 'PENDING' && !canConfirmDeposit(r) ? 'default' : 'outline'
                          }
                        >
                          <Link href={`/upravitelj/prijave/${r.id}`}>Preglej</Link>
                        </Button>
                        {canConfirmDeposit(r) && (
                          <DepositConfirmButton
                            registrationId={r.id}
                            bidderName={
                              bidder.type === 'COMPANY' && bidder.companyName
                                ? bidder.companyName
                                : bidder.fullName
                            }
                            paymentReference={r.paymentReference}
                            depositCents={a.depositCents.toString()}
                          />
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </DataTable>
            )}
          </>
        )}

        {tab === 'ponudbe' &&
          (!outcome || outcome.bids.length === 0 ? (
            <p className="text-subtle">Ponudb še ni.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {outcome.verification.valid && outcome.verification.priceConsistent ? (
                  <Badge variant="success">Veriga zgoščenih vrednosti je nespremenjena</Badge>
                ) : (
                  <Badge variant="destructive">Napaka v verigi ponudb – preverite takoj</Badge>
                )}
                {outcome.verification.timestamps.length > 0 && (
                  <TimestampBadge timestamps={outcome.verification.timestamps} />
                )}
              </div>
              <DataTable
                columns={[
                  { label: 'Št.', align: 'right' },
                  { label: 'Čas strežnika' },
                  { label: 'Dražitelj' },
                  { label: 'Vrsta' },
                  { label: 'Znesek', align: 'right' },
                ]}
              >
                {[...outcome.bids].reverse().map((b) => (
                  <tr key={b.seq}>
                    <Td align="right" className="text-subtle">
                      {b.seq}
                    </Td>
                    <Td className="whitespace-nowrap">{formatDateTime(b.serverTime)}</Td>
                    <Td>
                      {b.name} <span className="text-subtle">({b.pseudonym})</span>
                    </Td>
                    <Td>{BID_KIND_LABEL[b.kind]}</Td>
                    <Td align="right" className="font-semibold whitespace-nowrap">
                      {formatEuros(b.amountCents)}
                    </Td>
                  </tr>
                ))}
              </DataTable>
            </>
          ))}

        {tab === 'dokumenti' && (
          <Card title="Dokumenti">
            {!post?.reports.full && post?.refundOrders.length === 0 && !sale?.contract ? (
              <p className="text-subtle">Dokumenti dražbe bodo na voljo po njenem zaključku.</p>
            ) : (
              <ul className="divide-y divide-divider">
                {post?.reports.full && (
                  <li className="py-3 first:pt-0">
                    <DocLink id={post.reports.full.id}>Zapisnik o dražbi (z identitetami)</DocLink>
                  </li>
                )}
                {post?.reports.public && (
                  <li className="py-3 first:pt-0">
                    <DocLink id={post.reports.public.id}>
                      Zapisnik o dražbi – javna različica (brez identitet)
                    </DocLink>
                  </li>
                )}
                {post?.refundOrders.map((d) => (
                  <li key={d.id} className="py-3 first:pt-0">
                    Nalog SEPA: <DocLink id={d.id}>{d.filename}</DocLink>{' '}
                    <span className="text-subtle">({formatDateTime(d.createdAt)})</span>
                  </li>
                ))}
                {sale?.contract && (
                  <li className="py-3 first:pt-0">
                    Pogodba: <DocLink id={sale.contract.id}>{sale.contract.filename}</DocLink>
                  </li>
                )}
              </ul>
            )}
            <p className="mt-3 text-[13px] text-subtle">
              Dokumenti predmeta prodaje so na{' '}
              <Link href={`/upravitelj/predmeti/${lot.id}`} className="inline-link">
                strani predmeta
              </Link>
              .
            </p>
          </Card>
        )}
      </div>
    </>
  );
}
