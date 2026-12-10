import { type BidderProfileInput } from '@domik/shared';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import * as auctionService from './auctions/service';
import * as bidderService from './bidders/service';
import * as caseService from './cases/service';
import { type Actor } from './context';
import * as lotService from './lots/service';
import * as registrationService from './registrations/service';
import * as signing from './registrations/signing';
import {
  ascendingInput,
  caseInput,
  createHarness,
  domainError,
  type Harness,
  lotInput,
  PDF_BYTES,
  PNG_BYTES,
} from './testing/harness';

let h: Harness;
beforeAll(() => {
  h = createHarness(inject('databaseUrl'));
});
afterAll(async () => {
  await h.close();
});

const META = { ipAddress: '203.0.113.7', userAgent: 'vitest' };

const person: BidderProfileInput = {
  type: 'PERSON',
  fullName: 'Janez Novak',
  taxId: '12345679',
  address: 'Slovenska cesta 1, 1000 Ljubljana',
  phone: '041 123 456',
  companyName: null,
  companyRegNo: null,
  representativeName: null,
  actsAsLegalRepresentative: true,
};

async function registered(profile: BidderProfileInput = person) {
  const trustee = await h.trustee();
  const c = await caseService.createCase(h.ctx, trustee, caseInput());
  const lot = await lotService.createLot(h.ctx, trustee, c.id, lotInput());
  const draft = await auctionService.createAuction(h.ctx, trustee, lot.id, ascendingInput());
  const auction = await auctionService.publishAuction(h.ctx, trustee, draft.id);
  const bidder: Actor = await h.bidder();
  await bidderService.saveProfile(h.ctx, bidder, profile);
  await bidderService.uploadDocument(h.ctx, bidder, {
    kind: 'ID_DOCUMENT',
    filename: 'osebna.png',
    bytes: PNG_BYTES,
  });
  const reg = await registrationService.registerForAuction(h.ctx, bidder, auction.id);
  return { trustee, auction, bidder, reg };
}

describe('signing the bidder statement in the portal', () => {
  it('stores a signed PDF, an append-only signature record and the audit entry', async () => {
    const { auction, bidder, reg, trustee } = await registered();
    const view = await signing.getStatementSigning(h.ctx, bidder, reg.id);
    expect(view).toMatchObject({ signerName: 'Janez Novak', canSign: true, signature: null });

    const sig = await signing.signStatement(
      h.ctx,
      bidder,
      reg.id,
      { signerName: '  janez   NOVAK ', agree: true, contentSha256: view.contentSha256 },
      META,
    );
    expect(sig).toMatchObject({
      registrationId: reg.id,
      method: 'CLICK',
      signerName: 'janez   NOVAK',
      contentSha256: view.contentSha256,
      ipAddress: '203.0.113.7',
    });

    // The PDF carries the statement plus the signature section, without blank signature lines.
    const pdf = h.pdf.rendered.at(-1);
    expect(pdf?.signature).toBeUndefined();
    expect(JSON.stringify(pdf?.sections.at(-1))).toContain(view.contentSha256);

    const mine = await registrationService.getMyRegistrationForAuction(h.ctx, bidder, auction.id);
    expect(mine?.statement?.id).toBe(sig.documentId);
    expect(mine?.statementSignature?.id).toBe(sig.id);
    expect(mine?.statement?.kind).toBe('EXCLUSION_STATEMENT');

    // The trustee sees it as the signed statement: no "statement missing" blocker.
    const review = await registrationService.getRegistrationReview(h.ctx, trustee, reg.id);
    expect(review.blockers.join(' ')).not.toMatch(/izjave/);

    const audit = await h.ctx.uow.repos.auditLog.listForEntity('auction_registration', reg.id);
    expect(audit.map((a) => a.action)).toContain('registration.statement_signed');

    expect((await signing.getStatementSigning(h.ctx, bidder, reg.id)).canSign).toBe(false);
    const again = await domainError(
      signing.signStatement(
        h.ctx,
        bidder,
        reg.id,
        { signerName: 'Janez Novak', agree: true, contentSha256: view.contentSha256 },
        META,
      ),
    );
    expect(again.message).toBe('Izjava je že podpisana.');
  });

  it('rejects another name and a text that changed since it was shown', async () => {
    const { bidder, reg } = await registered();
    const { contentSha256 } = await signing.getStatementSigning(h.ctx, bidder, reg.id);
    const wrongName = await domainError(
      signing.signStatement(
        h.ctx,
        bidder,
        reg.id,
        { signerName: 'Marko Novak', agree: true, contentSha256 },
        META,
      ),
    );
    expect(wrongName.fields?.signerName).toMatch(/Janez Novak/);

    const stale = await domainError(
      signing.signStatement(
        h.ctx,
        bidder,
        reg.id,
        { signerName: 'Janez Novak', agree: true, contentSha256: '0'.repeat(64) },
        META,
      ),
    );
    expect(stale.code).toBe('CONFLICT');
  });

  it('a company signs with the representative; an upload afterwards keeps the signed PDF', async () => {
    const { auction, bidder, reg } = await registered({
      ...person,
      type: 'COMPANY',
      fullName: 'Maja Kovač',
      companyName: 'Nepremičnine Kovač d.o.o.',
      companyRegNo: '7654321000',
      representativeName: 'Maja Kovač',
    });
    const view = await signing.getStatementSigning(h.ctx, bidder, reg.id);
    expect(view.signerName).toBe('Maja Kovač');
    const sig = await signing.signStatement(
      h.ctx,
      bidder,
      reg.id,
      { signerName: 'Maja Kovač', agree: true, contentSha256: view.contentSha256 },
      META,
    );
    const signedDoc = await h.ctx.uow.repos.documents.findById(sig.documentId);

    const upload = await registrationService.uploadSignedStatement(h.ctx, bidder, reg.id, {
      filename: 'izjava-qes.pdf',
      bytes: PDF_BYTES,
    });
    const mine = await registrationService.getMyRegistrationForAuction(h.ctx, bidder, auction.id);
    expect(mine?.statement?.id).toBe(upload.id);
    expect(mine?.statementSignature).toBeNull();
    // The portal-signed PDF is evidence and stays stored.
    expect(signedDoc && h.storage.objects.has(signedDoc.s3Key)).toBe(true);
  });
});
