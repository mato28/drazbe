import { desc, eq } from 'drizzle-orm';
import { one } from './_util';
import { type Executor } from '../client';
import { documentSignatures } from '../schema';

export type DocumentSignatureRow = typeof documentSignatures.$inferSelect;
export type NewDocumentSignature = typeof documentSignatures.$inferInsert;

export function documentSignaturesRepository(db: Executor) {
  return {
    async append(data: NewDocumentSignature): Promise<DocumentSignatureRow> {
      return one(await db.insert(documentSignatures).values(data).returning());
    },
    async listByRegistration(registrationId: string): Promise<DocumentSignatureRow[]> {
      return db
        .select()
        .from(documentSignatures)
        .where(eq(documentSignatures.registrationId, registrationId))
        .orderBy(desc(documentSignatures.signedAt));
    },
    async findByDocument(documentId: string): Promise<DocumentSignatureRow | undefined> {
      const [row] = await db
        .select()
        .from(documentSignatures)
        .where(eq(documentSignatures.documentId, documentId));
      return row;
    },
  };
}
