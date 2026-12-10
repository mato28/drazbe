import { createHash } from 'node:crypto';
import { type DocumentSignatureRow } from '@domik/db';
import { type StatementSignatureInput } from '@domik/shared';
import { auditSnapshot } from '../audit';
import { type RequestMeta } from '../bidding/attempts';
import { type Actor, type ServiceContext } from '../context';
import { removeDocument, storeGeneratedDocument } from '../documents/service';
import { DomainError, validationError } from '../errors';
import { formatTimestamp } from '../time-format';
import {
  assertRegistrationOpen,
  type Detailed,
  requireOwnRegistration,
  statementContentFor,
} from './service';
import { type DocumentContent } from './statement';

/** How the bidder confirmed their signature. SMS_OTP adds a code sent to the profile phone. */
export type SignatureMethod = 'CLICK' | 'SMS_OTP';

const METHOD_LABEL: Record<SignatureMethod, string> = {
  CLICK: 'Enostavni elektronski podpis v portalu (prijavljen dražitelj, vnos imena in potrditev)',
  SMS_OTP: 'Enostavni elektronski podpis v portalu s kodo SMS',
};

/** Fingerprint of a document's content: what the signer saw is exactly what gets signed. */
export function contentFingerprint(content: DocumentContent): string {
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}

/** The name the bidder signs with: the person, or the company's representative. */
export function expectedSignerName(bidder: Detailed['bidder']): string {
  return bidder.type === 'COMPANY'
    ? (bidder.representativeName ?? bidder.fullName)
    : bidder.fullName;
}

const normalizeName = (s: string): string =>
  s.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('sl');

export interface StatementSigning {
  title: string;
  content: DocumentContent;
  contentSha256: string;
  signerName: string;
  /** Present once signed in the portal. */
  signature: DocumentSignatureRow | null;
  /** Signing is possible: registration pending, before the deadline, not yet signed. */
  canSign: boolean;
}

async function currentSignature(ctx: ServiceContext, d: Detailed) {
  const docId = d.registration.statementSignedDocId;
  return docId ? ((await ctx.uow.repos.documentSignatures.findByDocument(docId)) ?? null) : null;
}

function signable(d: Detailed, now: Date): boolean {
  return (
    d.registration.status === 'PENDING' &&
    d.auction.status === 'PUBLISHED' &&
    now.getTime() < d.auction.registrationDeadline.getTime()
  );
}

/** The statement as the bidder reads it on the signing page. */
export async function getStatementSigning(
  ctx: ServiceContext,
  actor: Actor,
  registrationId: string,
): Promise<StatementSigning> {
  const d = await requireOwnRegistration(ctx, actor, registrationId);
  const content = statementContentFor(d);
  const signature = await currentSignature(ctx, d);
  return {
    title: 'Izjava dražitelja',
    content,
    contentSha256: contentFingerprint(content),
    signerName: expectedSignerName(d.bidder),
    signature,
    canSign: signature === null && signable(d, ctx.clock.now()),
  };
}

/**
 * Signs the bidder statement in the portal: stores a PDF of the statement with a signature
 * section (signer, method, server time, IP, content fingerprint) and an append-only signature
 * record, and makes it the registration's signed statement.
 */
// LEGAL-REVIEW: simple electronic signature (click / later SMS code) for the bidder statement — see docs/legal-review.md
export async function signStatement(
  ctx: ServiceContext,
  actor: Actor,
  registrationId: string,
  input: StatementSignatureInput,
  meta: RequestMeta,
  method: SignatureMethod = 'CLICK',
): Promise<DocumentSignatureRow> {
  const d = await requireOwnRegistration(ctx, actor, registrationId);
  if (d.registration.status !== 'PENDING') {
    throw new DomainError(
      'CONFLICT',
      'Prijava je že obravnavana, zato izjave ni več mogoče podpisati.',
    );
  }
  assertRegistrationOpen(d.auction, ctx.clock.now());
  if (await currentSignature(ctx, d)) {
    throw new DomainError('CONFLICT', 'Izjava je že podpisana.');
  }

  const expected = expectedSignerName(d.bidder);
  if (normalizeName(input.signerName) !== normalizeName(expected)) {
    throw validationError({
      signerName: `Vpišite ime in priimek, kot sta navedena v vašem profilu (${expected}).`,
    });
  }
  const content = statementContentFor(d);
  const contentSha256 = contentFingerprint(content);
  if (contentSha256 !== input.contentSha256) {
    throw new DomainError(
      'CONFLICT',
      'Besedilo izjave se je medtem spremenilo. Osvežite stran in ga preberite znova.',
    );
  }

  const signedAt = ctx.clock.now();
  const signed: DocumentContent = {
    ...content,
    sections: [
      ...content.sections,
      {
        heading: `${String(content.sections.length + 1)}. Elektronski podpis`,
        rows: [
          ['Podpisnik', input.signerName.trim()],
          ['Način podpisa', METHOD_LABEL[method]],
          ['Čas podpisa', formatTimestamp(signedAt)],
          ['IP naslov', meta.ipAddress ?? '—'],
          ['Prstni odtis besedila (SHA-256)', contentSha256],
        ],
      },
    ],
    signature: undefined,
    footer: `Izjava za dražbo št. ${String(d.auction.number)} · ${d.registration.pseudonym} · sklic ${d.registration.paymentReference} · podpisano v portalu ${formatTimestamp(signedAt)}`,
  };
  const bytes = await ctx.pdf.render(signed);

  let signature: DocumentSignatureRow | undefined;
  const previousId = d.registration.statementSignedDocId;
  await storeGeneratedDocument(
    ctx,
    actor.userId,
    {
      ownerType: 'AUCTION_REGISTRATION',
      ownerId: d.registration.id,
      kind: 'EXCLUSION_STATEMENT',
      filename: `izjava-drazba-${String(d.auction.number)}-podpisana.pdf`,
      bytes,
      mime: 'application/pdf',
      extension: 'pdf',
      keyPrefix: `registrations/${d.registration.id}`,
    },
    async (repos, doc) => {
      await repos.auctionRegistrations.update(d.registration.id, { statementSignedDocId: doc.id });
      signature = await repos.documentSignatures.append({
        registrationId: d.registration.id,
        documentId: doc.id,
        signerUserId: actor.userId,
        signerName: input.signerName.trim(),
        method,
        contentSha256,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        signedAt,
      });
      await repos.auditLog.append({
        actorId: actor.userId,
        entity: 'auction_registration',
        entityId: d.registration.id,
        action: 'registration.statement_signed',
        before: { statementSignedDocId: previousId },
        after: auditSnapshot(signature),
        at: signedAt,
      });
    },
  );
  if (!signature) throw new Error('signature was not stored');
  // An earlier uploaded (unsigned-in-portal) statement is replaced, like a new upload replaces it.
  const previous = previousId ? await ctx.uow.repos.documents.findById(previousId) : undefined;
  if (previous) await removeDocument(ctx, actor, previous);
  return signature;
}
