/** Dev CLI for the seed: `pnpm db:seed`. Uploads the lot photos to S3 when S3_* is configured. */
import { fileURLToPath } from 'node:url';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { seed, SEED_PASSWORD, SEED_USERS, type SeedPhotoStorage } from './seed';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed in production.');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

function photoStorage(): SeedPhotoStorage | undefined {
  const { S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  if (!S3_ENDPOINT || !S3_REGION || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
    return undefined;
  }
  const client = new S3Client({
    endpoint: S3_ENDPOINT,
    region: S3_REGION,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
    credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
  });
  return {
    async put(key, body, contentType) {
      await client.send(
        new PutObjectCommand({ Bucket: S3_BUCKET, Key: key, Body: body, ContentType: contentType }),
      );
    },
  };
}

const storage = photoStorage();
if (!storage) console.warn('S3_* is not set: seeding without lot photos.');
const result = await seed(url, {
  photos: storage
    ? { dir: fileURLToPath(new URL('../seed-photos', import.meta.url)), storage }
    : undefined,
});
if (result === 'skipped') {
  console.log('Seed skipped: data already present (use `pnpm db:reset` to start over).');
} else {
  console.log(`Seeded. All users have the password "${SEED_PASSWORD}":`);
  for (const u of Object.values(SEED_USERS)) console.log(`  ${u.role.padEnd(8)} ${u.email}`);
}
