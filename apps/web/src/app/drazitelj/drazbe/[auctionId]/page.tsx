import {
  bidderService,
  DomainError,
  formatIban,
  getBidderPostAuction,
  publicService,
  registrationService,
} from '@domik/core';
import { formatCents, formatDateTime, SALE_STATUS_LABEL } from '@domik/shared';
import { Check, Clock, FileText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { RegisterTerms } from '@/components/bidder/register-terms';
import { StatementUpload } from '@/components/bidder/statement-upload';
import { BuyerContractUpload } from '@/components/post-auction/buyer-contract-upload';
import { RefundIbanForm } from '@/components/post-auction/refund-iban-form';
import { SignatureCheckView } from '@/components/post-auction/signature-check';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Steps } from '@/components/ui/steps';
import { formatEuros } from '@/lib/format';
import { publicDocumentUrl } from '@/lib/site';
import { cn } from '@/lib/utils';
import { serviceContext } from '@/server/services';
import { bidderActor, pageId } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Prijava na dražbo' };

const STEPS = ['Pogoji', 'Varščina', 'Potrditev'] as const;

function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section className={cn('rounded-3xl border border-border bg-card', className)}>
      {children}
    </section>
  );
}

/** One line of the deposit payment details, optionally with a copy button. */
function PayLine({
  label,
  value,
  copy,
  strong,
}: {
  label: string;
  value: ReactNode;
  copy?: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-divider py-3">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-subtle">{label}</div>
        <div className={cn('mt-0.5 break-words', strong ? 'text-lg font-bold' : 'font-medium')}>
          {value}
        </div>
      </div>
      {copy !== undefined && <CopyButton value={copy} />}
    </div>
  );
}

/** Label left, value right (post-auction details). */
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-divider py-3 text-[15px] last:border-b-0">
      <span className="text-subtle">{label}</span>
      <span className="text-right font-medium break-words">{children}</span>
    </div>
  );
}

/** Progress line in the "Potrditev" step: done (green tick), current (amber dot) or to do. */
function Progress({
  state,
  children,
}: {
  state: 'done' | 'current' | 'todo';
  children: ReactNode;
}) {
  return (
    <li
      className={cn(
        'flex items-center gap-3.5 py-3 text-base',
        state === 'current' && 'font-semibold',
        state === 'todo' && 'text-subtle',
      )}
    >
      <span
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full',
          state === 'done' && 'bg-success-bg text-success',
          state === 'current' && 'bg-warning-bg',
          state === 'todo' && 'border-[1.5px] border-input',
        )}
      >
        {state === 'done' && <Check className="size-4" aria-label="Opravljeno" />}
        {state === 'current' && <span className="size-2 rounded-full bg-[#D97706]" />}
      </span>
      {children}
    </li>
  );
}

export default async function AuctionRegistrationPage({
  params,
  searchParams,
}: {
  params: Promise<{ auctionId: string }>;
  searchParams: Promise<{ korak?: string }>;
}) {
  const actor = await bidderActor();
  const auctionId = await pageId(params, 'auctionId');
  const { korak } = await searchParams;
  const ctx = serviceContext();

  const auction = await publicService.getPublicAuction(ctx, auctionId).catch((e: unknown) => {
    if (e instanceof DomainError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  const [mine, onboarding] = await Promise.all([
    registrationService.getMyRegistrationForAuction(ctx, actor, auctionId),
    bidderService.getOnboarding(ctx, actor),
  ]);

  const r = mine?.registration;
  const post =
    auction.closedAt !== null && r?.status === 'APPROVED'
      ? await getBidderPostAuction(ctx, actor, auctionId)
      : null;

  const summary = (
    <div className="flex items-center gap-3.5 rounded-2xl border border-border bg-card p-3 num">
      <div className="h-14 w-[72px] shrink-0 overflow-hidden rounded-md bg-placeholder">
        {auction.coverPhotoId && (
          // eslint-disable-next-line @next/next/no-img-element -- served via a signed-URL redirect
          <img
            src={publicDocumentUrl(auction.coverPhotoId)}
            alt=""
            className="size-full object-cover"
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-base font-semibold">{auction.title}</div>
        {auction.municipality && (
          <div className="mt-0.5 text-sm text-subtle">{auction.municipality}</div>
        )}
      </div>
      <div className="text-right">
        <div className="text-xs text-subtle">Varščina</div>
        <div className="text-base font-bold">{formatEuros(auction.depositCents)}</div>
      </div>
    </div>
  );

  const frame = (title: string, step: number | null, children: ReactNode) => (
    <div className="mx-auto flex max-w-[640px] flex-col gap-7">
      <Link href={`/drazbe/${auction.id}`} className="text-sm text-subtle hover:text-ink">
        ← Nazaj na dražbo
      </Link>
      <h1 className="-mb-1 text-[clamp(30px,4vw,40px)] font-bold tracking-[-1.2px]">{title}</h1>
      {step !== null && <Steps steps={STEPS} current={step} />}
      {summary}
      {children}
    </div>
  );

  // --- not registered yet ----------------------------------------------------
  if (!mine || !r) {
    const open = auction.phase === 'REGISTRATION_OPEN';
    return frame(
      'Prijava na dražbo',
      1,
      !open ? (
        <Alert variant="warning">
          Prijava na to dražbo ni več mogoča (rok za prijavo:{' '}
          {formatDateTime(auction.registrationDeadline)}).
        </Alert>
      ) : onboarding.missing.length > 0 ? (
        <Alert variant="warning" className="grid gap-2">
          <p className="font-medium">Pred prijavo na dražbo dokončajte svoj profil:</p>
          <ul className="list-disc pl-5">
            {onboarding.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <Button asChild size="sm" className="w-fit">
            <Link href="/drazitelj/profil">Uredi podatke</Link>
          </Button>
        </Alert>
      ) : (
        <RegisterTerms auctionId={auction.id} preemptionEnabled={auction.preemptionEnabled} />
      ),
    );
  }

  // --- after the auction -----------------------------------------------------
  if (post) {
    const sale = post.sale;
    const now = new Date();
    return frame(
      'Po dražbi',
      null,
      <>
        {post.isBuyer && sale ? (
          <>
            <Alert variant={sale.sale.status === 'DEFAULTED' ? 'destructive' : 'success'}>
              {sale.sale.status === 'DEFAULTED' ? (
                <>
                  <span className="font-medium">Obveznosti iz nakupa niso bile izpolnjene.</span>{' '}
                  {sale.sale.defaultReason} Varščina je zapadla v korist stečajne mase.
                </>
              ) : (
                <>
                  <span className="font-medium">Vaša ponudba je bila najvišja.</span> Kupnina{' '}
                  {formatCents(sale.amounts.priceCents)}; vplačana varščina{' '}
                  {formatCents(sale.amounts.depositAppliedCents)} se všteje vanjo.
                </>
              )}
            </Alert>
            <Card className="px-[22px] py-1">
              <Line label="Stanje">
                <Badge variant="secondary">{SALE_STATUS_LABEL[sale.sale.status]}</Badge>
              </Line>
              {sale.deadline && (
                <Line label="Naslednji korak">
                  <span className={sale.deadline.at < now ? 'text-danger' : ''}>
                    {sale.deadline.task} do {formatDateTime(sale.deadline.at)}
                  </span>
                </Line>
              )}
              {sale.signed && (
                <Line label="Podpisana pogodba">
                  <a
                    href={`/api/documents/${sale.signed.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-link"
                  >
                    {sale.signed.filename}
                  </a>
                </Line>
              )}
            </Card>

            {sale.sale.status === 'AWAITING_CONTRACT' && (
              <Card className="grid gap-3 p-6 text-[15px]">
                {sale.contract ? (
                  <>
                    <p className="text-ink-2">
                      Prenesite pogodbo, jo podpišite s{' '}
                      <strong>kvalificiranim elektronskim podpisom</strong> (npr. podpis s SI-PASS
                      ali lastnim kvalificiranim potrdilom, npr. SIGEN-CA, POSTArCA, Halcom) in
                      podpisano datoteko PDF naložite tukaj. Vsebine pogodbe ne spreminjajte. Podpis
                      mora biti na ime <strong>{sale.buyerSignerName}</strong>.
                    </p>
                    <Button asChild variant="outline" className="w-fit">
                      <a
                        href={`/api/documents/${sale.contract.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Prenesi pogodbo (PDF)
                      </a>
                    </Button>
                    {sale.buyerSigned ? (
                      <div className="grid gap-2">
                        <p>Podpisano pogodbo ste naložili. Čaka na podpis upravitelja.</p>
                        {sale.buyerSignatureCheck && (
                          <SignatureCheckView check={sale.buyerSignatureCheck} />
                        )}
                      </div>
                    ) : (
                      <BuyerContractUpload auctionId={auction.id} />
                    )}
                  </>
                ) : (
                  <p className="text-ink-2">
                    Upravitelj pripravlja prodajno pogodbo. Ko bo pripravljena, vas obvestimo po
                    e-pošti.
                  </p>
                )}
              </Card>
            )}

            {(sale.sale.status === 'CONTRACT_SIGNED' ||
              sale.sale.status === 'DOWN_PAYMENT_PAID') && (
              <Card className="px-[22px] pt-2.5 pb-[18px] num">
                <PayLine
                  label="Znesek"
                  strong
                  value={formatCents(
                    sale.sale.status === 'CONTRACT_SIGNED' && sale.amounts.downPaymentDueCents > 0n
                      ? sale.amounts.downPaymentDueCents
                      : sale.sale.status === 'CONTRACT_SIGNED'
                        ? sale.amounts.totalDueCents
                        : sale.amounts.remainderCents,
                  )}
                />
                <PayLine
                  label="Prejemnik"
                  value={mine.payment.payeeName}
                  copy={mine.payment.payeeName}
                />
                <PayLine
                  label="IBAN"
                  value={formatIban(mine.payment.payeeIban)}
                  copy={mine.payment.payeeIban}
                />
                <PayLine
                  label="Referenca"
                  value={mine.payment.reference}
                  copy={mine.payment.reference}
                />
              </Card>
            )}
          </>
        ) : (
          <Card className="grid gap-3 p-6 text-[15px]">
            <p>
              {r.depositStatus === 'REFUNDED'
                ? `Varščina ${formatCents(mine.payment.amountCents)} vam je bila vrnjena${r.refundedAt ? ` (${formatDateTime(r.refundedAt)})` : ''}.`
                : r.depositStatus === 'REFUND_PENDING'
                  ? `Dražba je zaključena. Upravitelj vam bo vrnil varščino ${formatCents(mine.payment.amountCents)}.`
                  : 'Dražba je zaključena.'}
            </p>
            {r.depositStatus === 'REFUND_PENDING' &&
              (post.registration.refundOrderDocId ? (
                <p className="text-ink-2">
                  Vračilo je v obdelavi na račun{' '}
                  <span className="font-medium">{post.registration.refundIban}</span>.
                </p>
              ) : (
                <RefundIbanForm registrationId={r.id} current={post.registration.refundIban} />
              ))}
          </Card>
        )}
        {post.publicReport && (
          <p className="text-sm text-subtle">
            <a
              href={`/api/documents/${post.publicReport.id}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium inline-link"
            >
              Zapisnik o dražbi (PDF)
            </a>{' '}
            – javna različica, dražitelji so navedeni z oznakami.
          </p>
        )}
      </>,
    );
  }

  // --- registered: steps -----------------------------------------------------
  const { payment, statement, statementSignature, canUploadStatement, identityStatus } = mine;
  // After the auction the deposit becomes APPLIED / REFUND_PENDING / … — it was still paid.
  const paid = r.depositStatus !== 'PENDING';
  const approved = r.status === 'APPROVED';
  const step = statement === null ? 1 : !paid && korak !== 'potrditev' ? 2 : 3;

  const alerts = (
    <>
      {r.status === 'REJECTED' && (
        <Alert variant="destructive">
          <span className="font-medium">Prijava je zavrnjena.</span> {r.rejectionReason}
        </Alert>
      )}
      {identityStatus === 'REJECTED' && r.status !== 'REJECTED' && (
        <Alert variant="destructive">
          Upravitelj je zavrnil preverjanje identitete: {onboarding.profile?.rejectionReason}{' '}
          <Link href="/drazitelj/profil" className="underline underline-offset-2">
            Popravite podatke.
          </Link>
        </Alert>
      )}
    </>
  );

  const documents = (
    <section>
      <h2 className="mb-2.5 text-xl font-bold tracking-[-0.4px]">Dokumenti za podpis</h2>
      <Card className="px-[18px] py-1">
        <div className="flex flex-wrap items-center gap-3.5 py-3.5">
          <FileText className="size-5 shrink-0 text-subtle" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="text-base font-medium">Izjava dražitelja</div>
            <div className={cn('mt-0.5 text-[13px]', statement ? 'text-success' : 'text-subtle')}>
              {statementSignature
                ? `Podpisano ${formatDateTime(statementSignature.signedAt)}`
                : statement
                  ? `Naloženo ${formatDateTime(statement.createdAt)}`
                  : 'Čaka na podpis'}
            </div>
          </div>
          {statement === null && canUploadStatement && (
            <Button asChild size="sm">
              <Link href={`/drazitelj/drazbe/${auction.id}/podpis`}>Podpiši</Link>
            </Button>
          )}
          <a
            href={
              statement ? `/api/documents/${statement.id}` : `/api/registrations/${r.id}/statement`
            }
            target={statement ? '_blank' : undefined}
            rel="noreferrer"
            className="text-sm font-semibold text-link"
          >
            Prenesi
          </a>
        </div>
        {(statement === null || canUploadStatement) && (
          <div className="grid gap-3 border-t border-divider py-3.5 text-sm text-ink-2">
            {statement === null && (
              <p>
                Izjavo podpišite v portalu do {formatDateTime(auction.registrationDeadline)}. Lahko
                jo tudi prenesete, podpišete lastnoročno ali s kvalificiranim elektronskim podpisom
                in naložite.
              </p>
            )}
            {canUploadStatement && (
              <StatementUpload registrationId={r.id} replace={statement !== null} />
            )}
          </div>
        )}
      </Card>
    </section>
  );

  if (step === 1) {
    return frame(
      'Prijava na dražbo',
      1,
      <>
        {alerts}
        {documents}
      </>,
    );
  }

  if (step === 2) {
    return frame(
      'Prijava na dražbo',
      2,
      <>
        {alerts}
        <Card className="px-[22px] pt-2.5 pb-[18px] num">
          <PayLine label="Prejemnik" value={payment.payeeName} copy={payment.payeeName} />
          <PayLine label="IBAN" value={formatIban(payment.payeeIban)} copy={payment.payeeIban} />
          <PayLine
            label="Znesek"
            strong
            value={formatCents(payment.amountCents)}
            copy={formatCents(payment.amountCents).replace(/\s?€$/, '')}
          />
          <PayLine label="Referenca" value={payment.reference} copy={payment.reference} />
          <PayLine label="Namen" value={payment.purpose} />
          <div className="flex flex-wrap items-center gap-[18px] pt-[18px]">
            {/* eslint-disable-next-line @next/next/no-img-element -- generated SVG */}
            <img
              src={`/api/registrations/${r.id}/upn-qr`}
              alt="UPN QR koda"
              width={132}
              height={132}
              className="shrink-0 rounded-lg border border-border bg-white p-1"
            />
            <p className="min-w-[200px] flex-1 text-sm leading-[1.55] text-ink-2">
              Skenirajte z mobilno banko ali plačajte ročno. Plačajte z računa na svoje ime do{' '}
              <strong className="text-ink">{formatDateTime(payment.dueDate)}</strong>.
            </p>
          </div>
        </Card>
        <Button asChild size="lg" className="h-14 w-full text-base">
          <Link href={`/drazitelj/drazbe/${auction.id}?korak=potrditev`}>Plačal sem</Link>
        </Button>
      </>,
    );
  }

  return frame(
    'Prijava na dražbo',
    approved ? 4 : 3,
    <>
      {alerts}
      <Card className="px-6 py-7">
        <div
          className={cn(
            'flex size-[52px] items-center justify-center rounded-2xl',
            approved ? 'bg-success-bg text-success' : 'bg-warning-bg text-warning',
          )}
        >
          {approved ? (
            <Check className="size-6" aria-hidden />
          ) : (
            <Clock className="size-6" aria-hidden />
          )}
        </div>
        <h2 className="mt-[18px] text-[26px] font-bold tracking-[-0.6px]">
          {approved ? 'Prijava je potrjena' : 'Čakamo na potrditev varščine'}
        </h2>
        <p className="mt-2 text-base leading-[1.55] text-ink-2">
          {approved
            ? `Na dražbi, ki se začne ${formatDateTime(auction.startsAt)}, boste dražili pod oznako ${r.pseudonym}.`
            : 'Ko upravitelj potrdi plačilo, vas obvestimo po e-pošti in lahko začnete dražiti.'}
        </p>
        <ul className="mt-5 border-t border-divider pt-2">
          <Progress state="done">Prijava oddana</Progress>
          <Progress state={paid ? 'done' : 'current'}>Varščina plačana</Progress>
          <Progress state={approved ? 'done' : paid ? 'current' : 'todo'}>
            Potrditev upravitelja
          </Progress>
          <Progress state={approved ? 'current' : 'todo'}>Draženje</Progress>
        </ul>
      </Card>
      <Button
        asChild
        size="lg"
        variant={approved ? 'default' : 'outline'}
        className="h-14 w-full text-base"
      >
        <Link href={`/drazbe/${auction.id}`}>Nazaj na dražbo</Link>
      </Button>
      {!approved && documents}
    </>,
  );
}
