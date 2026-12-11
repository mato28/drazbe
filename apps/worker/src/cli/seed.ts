/**
 * Seeds fictitious test accounts and auctions on a TEST environment (staging):
 *   ALLOW_DEMO_DATA=true SEED_PASSWORD=... node dist/cli/seed.js
 * Refuses unless ALLOW_DEMO_DATA=true, and requires an explicit SEED_PASSWORD (the environment
 * is reachable from the internet, so the dev default password must not be used).
 * Lot photos are read from `seed-photos/` next to `dist/` (copied into the image) and uploaded
 * to the app's S3 bucket; override the folder with SEED_PHOTOS_DIR.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { seed, SEED_USERS } from '@domik/db/seed';
import { loadWorkerConfig } from '@domik/shared/config';
import { createS3Storage } from '@domik/storage';

if (process.env.ALLOW_DEMO_DATA !== 'true') {
  console.error('Refusing to seed: set ALLOW_DEMO_DATA=true (test environments only).');
  process.exit(1);
}
const password = process.env.SEED_PASSWORD;
if (!password || password.length < 10) {
  console.error('SEED_PASSWORD must be set (at least 10 characters).');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const config = loadWorkerConfig();
const photosDir =
  process.env.SEED_PHOTOS_DIR ?? fileURLToPath(new URL('../../seed-photos', import.meta.url));
const photos = existsSync(photosDir)
  ? {
      dir: photosDir,
      storage: createS3Storage({
        endpoint: config.S3_ENDPOINT,
        region: config.S3_REGION,
        bucket: config.S3_BUCKET,
        accessKeyId: config.S3_ACCESS_KEY_ID,
        secretAccessKey: config.S3_SECRET_ACCESS_KEY,
        forcePathStyle: config.S3_FORCE_PATH_STYLE,
      }),
    }
  : undefined;
if (!photos) console.warn(`No seed photos in ${photosDir}: seeding without lot photos.`);
const result = await seed(url, { photos });
if (result === 'skipped') {
  console.log('Seed skipped: data already present.');
} else {
  console.log('Seeded. All users have the password from SEED_PASSWORD:');
  for (const u of Object.values(SEED_USERS)) console.log(`  ${u.role.padEnd(8)} ${u.email}`);
}
