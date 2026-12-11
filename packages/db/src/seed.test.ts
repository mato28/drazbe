import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { verifyPassword } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type DbHandle } from './client';
import { createRepositories } from './repositories';
import { accounts } from './schema';
import { seed, SEED_USERS, type SeedPhotoStorage } from './seed';
import { SEED_LISTINGS } from './seed-catalog';

let handle: DbHandle;

beforeAll(() => {
  handle = createDb(inject('databaseUrl'), { max: 2 });
});
afterAll(async () => {
  await handle.close();
});

describe('seed', () => {
  it('creates admin, trustee with case + lot, and two verified bidders; is idempotent', async () => {
    const url = inject('databaseUrl');
    const uploaded = new Map<string, { body: Uint8Array; contentType: string }>();
    const storage: SeedPhotoStorage = {
      put: (key, body, contentType) => {
        uploaded.set(key, { body, contentType });
        return Promise.resolve();
      },
    };
    const dir = fileURLToPath(new URL('../seed-photos', import.meta.url));
    expect(await seed(url, { photos: { dir, storage } })).toBe('seeded');
    expect(await seed(url)).toBe('skipped');

    const repos = createRepositories(handle.db);
    for (const u of Object.values(SEED_USERS)) {
      const user = await repos.users.findByEmail(u.email);
      expect(user?.role).toBe(u.role);
      expect(user?.emailVerified).toBe(true);
    }

    const trusteeUser = await repos.users.findByEmail(SEED_USERS.trustee.email);
    const trustee = await repos.trustees.findByUserId(trusteeUser!.id);
    const cases = await repos.insolvencyCases.listByTrustee(trustee!.id);
    expect(cases).toHaveLength(1);
    const lots = await repos.lots.listByCase(cases[0]!.id);
    expect(lots).toHaveLength(SEED_LISTINGS.length + 1);
    expect(new Set(lots.map((l) => l.type))).toEqual(
      new Set(['REAL_ESTATE', 'VEHICLE', 'EQUIPMENT', 'INVENTORY', 'OTHER']),
    );
    expect(lots[0]?.appraisalValueCents).toBe(18_500_000n);
    const auctions = await repos.auctions.listByTrustee(trustee!.id);
    expect(auctions).toHaveLength(SEED_LISTINGS.length);
    expect(auctions.every((a) => a.status === 'PUBLISHED')).toBe(true);

    // 5–10 published listings per category.
    for (const type of ['REAL_ESTATE', 'VEHICLE', 'EQUIPMENT', 'INVENTORY', 'OTHER']) {
      const n = SEED_LISTINGS.filter((l) => l.lot.type === type).length;
      expect(n, type).toBeGreaterThanOrEqual(5);
      expect(n, type).toBeLessThanOrEqual(10);
    }

    // Every lot has its photos, in order, stored with a matching hash.
    const byTitle = new Map(SEED_LISTINGS.map((l) => [l.lot.title, l.photos]));
    let photoCount = 0;
    for (const lot of lots) {
      const photos = await repos.documents.listByOwner('LOT', lot.id);
      const expected = byTitle.get(lot.title) ?? ['stanovanje-spalnica', 'stanovanje-kuhinja'];
      expect(photos.map((p) => p.filename)).toEqual(expected.map((name) => `${name}.jpg`));
      for (const p of photos) {
        expect(p.kind).toBe('PHOTO');
        const object = uploaded.get(p.s3Key);
        expect(object?.contentType).toBe('image/jpeg');
        expect(p.sha256).toBe(createHash('sha256').update(object!.body).digest('hex'));
      }
      photoCount += photos.length;
    }
    expect(uploaded.size).toBe(photoCount);

    for (const u of [SEED_USERS.bidderPerson, SEED_USERS.bidderCompany]) {
      const user = await repos.users.findByEmail(u.email);
      const profile = await repos.bidderProfiles.findByUserId(user!.id);
      expect(profile?.status).toBe('VERIFIED');
    }
  });

  it('stores a Better Auth compatible password hash', async () => {
    const repos = createRepositories(handle.db);
    const admin = await repos.users.findByEmail(SEED_USERS.admin.email);
    const [account] = await handle.db.select().from(accounts).where(eq(accounts.userId, admin!.id));
    expect(account?.providerId).toBe('credential');
    expect(await verifyPassword({ hash: account!.password!, password: 'Domik-geslo-2026' })).toBe(
      true,
    );
  });
});
