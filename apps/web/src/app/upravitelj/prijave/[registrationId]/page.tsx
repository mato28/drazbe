import { registrationService } from '@domik/core';
import { BIDDER_TYPE_LABEL, DOCUMENT_KIND_LABEL, formatCents, formatDateTime } from '@domik/shared';
import { FileText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DepositBadge, IdentityBadge, RegistrationBadge } from '@/components/status-badges';
import { DepositConfirmButton } from '@/components/trustee/deposit-confirm';
import { RegistrationReviewActions } from '@/components/trustee/registration-review-actions';
import { Alert } from '@/components/ui/alert';
import { serviceContext } from '@/server/services';
import { load, pageId, trusteeActor } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Pregled prijave' };

function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <div className="grid gap-0.5 py-2.5 text-[15px] sm:grid-cols-[13rem_1fr] sm:gap-3">
      <dt className="text-subtle">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function DocLink({
  id,
  kind,
  filename,
  at,
}: {
  id: string;
  kind: string;
  filename: string;
  at: Date;
}) {
  return (
    <li className="group">
      <a
        href={`/api/documents/${id}`}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-3 py-3 group-first:pt-0"
      >
        <FileText className="size-[18px] shrink-0 text-link" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium">{DOCUMENT_KIND_LABEL[kind] ?? kind}</span>
          <span className="block truncate text-[13px] text-subtle">
            {filename} · naloženo {formatDateTime(at)}
          </span>
        </span>
        <span className="text-sm font-semibold text-link">Odpri</span>
      </a>
    </li>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4 rounded-3xl border border-border bg-card p-5 sm:p-[22px]">
      <h2 className="mb-2 text-[19px] font-bold tracking-[-0.3px]">{title}</h2>
      {children}
    </section>
  );
}

export default async function RegistrationReviewPage({
  params,
}: {
  params: Promise<{ registrationId: string }>;
}) {
  const actor = await trusteeActor();
  const id = await pageId(params, 'registrationId');
  const d = await load(() =>
    registrationService.getRegistrationReview(serviceContext(), actor, id),
  );
  const { registration: r, bidder: b, auction, lot, user } = d;
  const editable = auction.status === 'PUBLISHED' || auction.status === 'REGISTRATION_CLOSED';

  return (
    <>
      <Link
        href={`/upravitelj/drazbe/${auction.id}?zavihek=drazitelji`}
        className="flex w-fit items-center gap-1 text-sm font-medium text-subtle hover:text-ink"
      >
        ← {lot.title}
      </Link>
      <div className="mt-2.5 mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] text-subtle">
            Prijava na dražbo št. {auction.number} · {r.pseudonym}
          </div>
          <h1 className="mt-1 text-[clamp(26px,4vw,30px)] leading-tight font-bold tracking-[-0.9px]">
            {b.type === 'COMPANY' && b.companyName ? b.companyName : b.fullName}
          </h1>
        </div>
        <RegistrationBadge status={r.status} />
      </div>
      {r.status === 'REJECTED' && (
        <Alert variant="destructive" className="mb-4">
          <span className="font-medium">Prijava je zavrnjena.</span> {r.rejectionReason}
        </Alert>
      )}

      <RegistrationReviewActions
        registrationId={r.id}
        identityStatus={b.status}
        identityNeedsReview={d.identityNeedsReview}
        depositStatus={r.depositStatus}
        depositNote={r.depositNote}
        registrationStatus={r.status}
        blockers={d.blockers}
        preemptionEnabled={auction.preemptionEnabled}
        preemptionClaimed={r.preemptionClaimed}
        isPreemptionHolder={r.isPreemptionHolder}
        preemptionRank={r.preemptionRank}
        editable={editable}
        deposit={
          <DepositConfirmButton
            registrationId={r.id}
            bidderName={b.type === 'COMPANY' && b.companyName ? b.companyName : b.fullName}
            paymentReference={r.paymentReference}
            depositCents={auction.depositCents.toString()}
          />
        }
      />

      <Card title="Dražitelj">
        <dl className="divide-y divide-divider">
          <Row label="Identiteta">
            <span className="flex flex-wrap items-center gap-2">
              <IdentityBadge status={b.status} />
              {b.status === 'VERIFIED' && b.verifiedAt && (
                <span className="text-subtle">potrjena {formatDateTime(b.verifiedAt)}</span>
              )}
              {b.status === 'REJECTED' && <span>{b.rejectionReason}</span>}
            </span>
          </Row>
          <Row label="Vrsta">{BIDDER_TYPE_LABEL[b.type]}</Row>
          {b.type === 'COMPANY' && (
            <>
              <Row label="Pravna oseba">{b.companyName}</Row>
              <Row label="Matična številka">{b.companyRegNo}</Row>
              <Row label="Zakoniti zastopnik">{b.representativeName}</Row>
            </>
          )}
          <Row label={b.type === 'COMPANY' ? 'Oseba, ki draži' : 'Ime in priimek'}>
            {b.fullName}
            {b.type === 'COMPANY' &&
              (b.actsAsLegalRepresentative ? ' (zakoniti zastopnik)' : ' (po pooblastilu)')}
          </Row>
          <Row label="Davčna številka">{b.taxId}</Row>
          <Row label={b.type === 'COMPANY' ? 'Sedež' : 'Naslov'}>{b.address}</Row>
          <Row label="E-pošta">{user.email}</Row>
          <Row label="Telefon">{user.phone}</Row>
        </dl>
      </Card>

      <Card title="Dokumenti dražitelja">
        {d.bidderDocuments.length === 0 && !d.statement ? (
          <p className="text-sm text-subtle">Dražitelj še ni naložil dokumentov.</p>
        ) : (
          <ul className="divide-y divide-divider">
            {d.bidderDocuments.map((doc) => (
              <DocLink
                key={doc.id}
                id={doc.id}
                kind={doc.kind}
                filename={doc.filename}
                at={doc.createdAt}
              />
            ))}
            {d.statement && (
              <DocLink
                id={d.statement.id}
                kind={d.statement.kind}
                filename={d.statement.filename}
                at={d.statement.createdAt}
              />
            )}
          </ul>
        )}
        {!d.statement && <p className="text-sm text-subtle">Podpisana izjava še ni naložena.</p>}
        {d.statementSignature && (
          <p className="text-sm text-subtle">
            Izjavo je podpisal v portalu {d.statementSignature.signerName},{' '}
            {formatDateTime(d.statementSignature.signedAt)}
            {d.statementSignature.ipAddress ? ` (IP ${d.statementSignature.ipAddress})` : ''}.
          </p>
        )}
      </Card>

      <Card title="Varščina">
        <dl className="divide-y divide-divider">
          <Row label="Stanje">
            <DepositBadge status={r.depositStatus} />
          </Row>
          <Row label="Znesek">{formatCents(auction.depositCents)}</Row>
          <Row label="Sklic">
            <span className="font-mono">{r.paymentReference}</span>
          </Row>
          <Row label="Potrjeno">{r.depositPaidAt && formatDateTime(r.depositPaidAt)}</Row>
          <Row label="Opomba">{r.depositNote}</Row>
          <Row label="Prijava oddana">{formatDateTime(r.createdAt)}</Row>
          <Row label="Rok za prijavo">{formatDateTime(auction.registrationDeadline)}</Row>
        </dl>
      </Card>
    </>
  );
}
