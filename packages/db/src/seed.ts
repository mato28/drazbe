/**
 * Development seed: 1 admin, 1 trustee (+ case, 1 unpublished lot, and the published listings of
 * `seed-catalog.ts`, 5–10 per lot category), 2 verified bidders.
 * All data is fictitious. Idempotent: does nothing if the admin user already exists.
 * With `photos`, every lot also gets its photos from `seed-photos/`.
 *
 *   pnpm db:seed            # seed
 *   pnpm db:reset           # drop everything, migrate, seed (dev only)
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hashPassword } from 'better-auth/crypto';
import { createDb, type Transaction } from './client';
import { createRepositories } from './repositories';
import { one } from './repositories/_util';
import { SEED_LISTINGS } from './seed-catalog';
import { accounts, users } from './schema';

export const SEED_PASSWORD = process.env.SEED_PASSWORD ?? 'Domik-geslo-2026';

export const SEED_USERS = {
  admin: { email: 'admin@domik.local', name: 'Ana Administratorka', role: 'ADMIN' },
  trustee: { email: 'upravitelj@domik.local', name: 'Tomaž Upravitelj', role: 'TRUSTEE' },
  bidderPerson: { email: 'drazitelj1@domik.local', name: 'Janez Novak', role: 'BIDDER' },
  bidderCompany: { email: 'drazitelj2@domik.local', name: 'Maja Kovač', role: 'BIDDER' },
} as const;

/** Where seeded lot photos are uploaded (the S3 `ObjectStorage` port, structurally). */
export interface SeedPhotoStorage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
}

export interface SeedOptions {
  /** Upload the photos in `dir` (`<name>.jpg`) and attach them to the lots. */
  photos?: { dir: string; storage: SeedPhotoStorage };
}

async function createUser(
  tx: Transaction,
  u: (typeof SEED_USERS)[keyof typeof SEED_USERS],
  passwordHash: string,
) {
  const user = one(
    await tx
      .insert(users)
      .values({ email: u.email, name: u.name, role: u.role, emailVerified: true })
      .returning(),
  );
  // Better Auth stores email+password credentials as an account with providerId "credential".
  await tx.insert(accounts).values({
    userId: user.id,
    accountId: user.id,
    providerId: 'credential',
    password: passwordHash,
  });
  return user;
}

export async function seed(url: string, options: SeedOptions = {}): Promise<'seeded' | 'skipped'> {
  const handle = createDb(url, { max: 1 });
  try {
    const existing = await createRepositories(handle.db).users.findByEmail(SEED_USERS.admin.email);
    if (existing) return 'skipped';

    const passwordHash = await hashPassword(SEED_PASSWORD);
    await handle.db.transaction(async (tx) => {
      const repos = createRepositories(tx);
      const now = new Date();

      // Upload the photos and attach them to the lot, in order (createdAt decides the cover).
      let photoClock = now.getTime();
      const attachPhotos = async (lotId: string, names: string[], uploadedBy: string) => {
        if (!options.photos) return;
        for (const name of names) {
          const filename = `${name}.jpg`;
          const bytes = new Uint8Array(await readFile(join(options.photos.dir, filename)));
          const s3Key = `lots/${lotId}/${randomUUID()}.jpg`;
          await options.photos.storage.put(s3Key, bytes, 'image/jpeg');
          await repos.documents.create({
            ownerType: 'LOT',
            ownerId: lotId,
            kind: 'PHOTO',
            s3Key,
            filename,
            mime: 'image/jpeg',
            sizeBytes: bytes.byteLength,
            sha256: createHash('sha256').update(bytes).digest('hex'),
            uploadedBy,
            createdAt: new Date(++photoClock),
          });
        }
      };

      const admin = await createUser(tx, SEED_USERS.admin, passwordHash);
      const trusteeUser = await createUser(tx, SEED_USERS.trustee, passwordHash);
      const bidder1User = await createUser(tx, SEED_USERS.bidderPerson, passwordHash);
      const bidder2User = await createUser(tx, SEED_USERS.bidderCompany, passwordHash);

      const trustee = await repos.trustees.create({
        userId: trusteeUser.id,
        name: 'Tomaž Upravitelj',
        licenseNumber: 'SU-0001/2015',
        licenseIssuedOn: '2015-03-02',
        firmName: 'Upravitelj, svetovanje d.o.o.',
        firmRegistrationNumber: '1234567000',
        taxId: 'SI12345679',
        address: 'Dunajska cesta 1, 1000 Ljubljana',
        verifiedAt: now,
      });

      const insolvencyCase = await repos.insolvencyCases.create({
        trusteeId: trustee.id,
        court: 'Okrožno sodišče v Ljubljani',
        caseNumber: 'St 1234/2026',
        debtorName: 'Gradbeništvo Primer d.o.o. - v stečaju',
        debtorTaxId: '87654326',
        debtorAddress: 'Šmartinska cesta 152',
        debtorCity: '1000 Ljubljana',
        estateIban: 'SI56051008012340041',
        estateBank: 'Primer banka d.d.',
      });

      const apartment = await repos.lots.create({
        caseId: insolvencyCase.id,
        type: 'REAL_ESTATE',
        propertyKind: 'APARTMENT',
        municipality: 'Ljubljana',
        title: 'Dvosobno stanovanje, Ljubljana – Bežigrad',
        description:
          'Dvosobno stanovanje v 3. nadstropju večstanovanjske stavbe z balkonom in kletnim prostorom.',
        cadastralMunicipality: '1736 Bežigrad',
        parcelNumber: '1234/5',
        buildingId: '678',
        partId: '12',
        idZnak: '1736-678-12',
        areaM2: '58.40',
        address: 'Primerna ulica 10, 1000 Ljubljana',
        encumbrancesText:
          'Hipoteka v korist Primer banke d.d. (preneha s prodajo v stečajnem postopku).',
        appraisalValueCents: 18_500_000n,
        landUse: 'Območje stanovanj (SS)',
        isAgricultural: false,
      });
      await attachPhotos(
        apartment.id,
        ['stanovanje-spalnica', 'stanovanje-kuhinja'],
        trusteeUser.id,
      );

      // Published listings (dates are relative to the seed time).
      const day = 24 * 3600 * 1000;
      const atHour = (daysAhead: number): Date => {
        const d = new Date(now.getTime() + daysAhead * day);
        d.setUTCHours(9, 0, 0, 0);
        return d;
      };
      for (const listing of SEED_LISTINGS) {
        const lot = await repos.lots.create({ caseId: insolvencyCase.id, ...listing.lot });
        await attachPhotos(lot.id, listing.photos, trusteeUser.id);
        const startsAt = atHour(listing.daysAhead);
        const price = listing.startingPriceCents;
        await repos.auctions.create({
          lotId: lot.id,
          status: 'PUBLISHED',
          startingPriceCents: price,
          ...(listing.descending
            ? { type: 'DESCENDING' as const, ...listing.descending, stepDurationSec: 120 }
            : {
                type: 'ASCENDING' as const,
                bidIncrementCents: price / 50n,
                endsAt: new Date(startsAt.getTime() + 3600 * 1000),
              }),
          startsAt,
          registrationDeadline: new Date(startsAt.getTime() - 4 * day),
          depositCents: price / 10n,
          preemptionEnabled: listing.preemptionEnabled ?? false,
          publishedAt: now,
          courtApprovalRef: 'St 1234/2026, sklep o soglasju k prodaji',
        });
      }

      await repos.bidderProfiles.create({
        userId: bidder1User.id,
        type: 'PERSON',
        fullName: 'Janez Novak',
        taxId: '11111119',
        emso: '0101990500006',
        address: 'Slovenska cesta 1, 1000 Ljubljana',
        status: 'VERIFIED',
        verifiedBy: admin.id,
        verifiedAt: now,
      });

      await repos.bidderProfiles.create({
        userId: bidder2User.id,
        type: 'COMPANY',
        fullName: 'Maja Kovač',
        taxId: '22222227',
        address: 'Tržaška cesta 2, 2000 Maribor',
        companyName: 'Nepremičnine Kovač d.o.o.',
        companyRegNo: '7654321000',
        representativeName: 'Maja Kovač',
        status: 'VERIFIED',
        verifiedBy: admin.id,
        verifiedAt: now,
      });

      await repos.auditLog.append({
        actorId: null,
        entity: 'system',
        entityId: 'seed',
        action: 'seed.completed',
        after: { users: Object.values(SEED_USERS).map((u) => u.email) },
      });
    });
    return 'seeded';
  } finally {
    await handle.close();
  }
}
