import { DomainError, registrationService, statementSigningService } from '@domik/core';
import { formatDateTime } from '@domik/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SignDocument } from '@/components/bidder/sign-document';
import { DocumentText } from '@/components/documents/document-text';
import { Alert } from '@/components/ui/alert';
import { serviceContext } from '@/server/services';
import { bidderActor, pageId } from '@/server/trustee-page';

export const metadata: Metadata = { title: 'Podpis dokumenta' };

/** "Podpis dokumenta" (design Podpis): the bidder statement, signed in the portal. */
export default async function SignStatementPage({
  params,
}: {
  params: Promise<{ auctionId: string }>;
}) {
  const actor = await bidderActor();
  const auctionId = await pageId(params, 'auctionId');
  const ctx = serviceContext();
  const mine = await registrationService.getMyRegistrationForAuction(ctx, actor, auctionId);
  if (!mine) notFound();
  const doc = await statementSigningService
    .getStatementSigning(ctx, actor, mine.registration.id)
    .catch((e: unknown) => {
      if (e instanceof DomainError && e.code === 'NOT_FOUND') notFound();
      throw e;
    });
  const back = `/drazitelj/drazbe/${auctionId}`;

  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-6">
      <Link href={back} className="text-sm text-subtle hover:text-ink">
        ← Nazaj
      </Link>
      <h1 className="-mt-1 text-[clamp(30px,4vw,36px)] font-bold tracking-[-1px]">{doc.title}</h1>
      {doc.signature ? (
        <>
          <Alert variant="success">
            Podpisano {formatDateTime(doc.signature.signedAt)} · {doc.signature.signerName}
          </Alert>
          <div className="rounded-2xl border border-border bg-card px-8 py-9 max-sm:px-5 max-sm:py-6">
            <DocumentText content={doc.content} />
          </div>
        </>
      ) : doc.canSign ? (
        <SignDocument
          signUrl={`/api/registrations/${mine.registration.id}/statement/sign`}
          contentSha256={doc.contentSha256}
          doneHref={back}
        >
          <DocumentText content={doc.content} />
        </SignDocument>
      ) : (
        <Alert>Izjave ni več mogoče podpisati.</Alert>
      )}
    </div>
  );
}
