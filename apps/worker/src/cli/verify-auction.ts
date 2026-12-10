/**
 * Re-verifies the bid hash chain and the bid time-stamps (RFC 3161) of one auction.
 * TSA roots: TSA_CA_CERT_FILE, else the built-in development roots.
 *
 *   pnpm verify-auction <auctionId> [--export <dir>]
 *
 * --export writes an evidence package (frozen rules, hashed text + RFC 3161 token per bid,
 * the attempt chain and its seals, TSA roots, preveri.py, README) that an expert can check with
 * plain OpenSSL and Python (docs/evidence-format.md).
 *
 * Exit code 0 = intact, 1 = tampering / inconsistency found, 2 = usage error / not found.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { exportBidEvidence, verifyAuction } from '@domik/core';
import { createDb, createUnitOfWork } from '@domik/db';
import { loadTimestampTrust } from '../timestamping';

const args = process.argv.slice(2).filter((a) => a !== '--');
const exportIndex = args.indexOf('--export');
const exportDir = exportIndex >= 0 ? args[exportIndex + 1] : undefined;
const auctionId = args.find((a, i) => !a.startsWith('--') && i !== exportIndex + 1);
if (
  !auctionId ||
  !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(auctionId)
) {
  console.error('Usage: pnpm verify-auction <auctionId (uuid)> [--export <dir>]');
  process.exit(2);
}
if (exportIndex >= 0 && !exportDir) {
  console.error('--export needs a directory');
  process.exit(2);
}
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set');
  process.exit(2);
}

const handle = createDb(databaseUrl, { max: 1 });
try {
  const ctx = {
    uow: createUnitOfWork(handle.db),
    timestampTrust: loadTimestampTrust({ TSA_CA_CERT_FILE: process.env.TSA_CA_CERT_FILE }),
  };
  const result = await verifyAuction(ctx, auctionId);
  if (!result) {
    console.error(`Auction ${auctionId} not found.`);
    process.exitCode = 2;
  } else {
    console.log(`Auction:          ${result.auctionId}`);
    console.log(`Bids:             ${String(result.bidCount)}`);
    console.log(`Head hash:        ${result.headHash}`);
    console.log(`Price consistent: ${result.priceConsistent ? 'yes' : 'NO'}`);
    console.log(
      `Frozen rules:     ${result.rulesHash ?? 'none (auction has not started)'}${result.rulesChecked ? ', every bid follows them' : ''}`,
    );
    const at = result.attempts;
    console.log(
      `Attempts:         ${String(at.count)}, sealed up to ${String(at.sealedUpTo)}${at.lastSealAt ? ` at ${at.lastSealAt.toISOString()}` : ''}`,
    );
    console.log(`Events:           ${String(result.events.length)}`);
    for (const e of result.events) {
      const when = e.genTime ? `stamped ${e.genTime.toISOString()}` : e.status;
      console.log(`  ${String(e.seq)} ${e.kind} at ${e.at.toISOString()}, ${when}`);
    }
    const count = (s: string) => result.timestamps.filter((t) => t.status === s).length;
    console.log(
      `Time-stamps:      ${String(count('VALID'))} valid, ${String(count('PENDING'))} missing, ${String(count('INVALID'))} invalid`,
    );
    for (const t of result.timestamps) {
      if (t.genTime) {
        console.log(`  seq ${String(t.seq)}: ${t.genTime.toISOString()} by ${t.tsaName ?? '?'}`);
      }
    }
    for (const p of result.problems) console.log(`  ✗ seq ${String(p.seq)}: ${p.problem}`);
    console.log(result.valid ? 'OK: bid chain is intact.' : 'FAILED: bid log does not verify.');
    process.exitCode = result.valid ? 0 : 1;
    if (exportDir) {
      const files = (await exportBidEvidence(ctx, auctionId, ctx.timestampTrust)) ?? [];
      mkdirSync(exportDir, { recursive: true });
      for (const f of files) {
        mkdirSync(dirname(join(exportDir, f.name)), { recursive: true });
        writeFileSync(join(exportDir, f.name), f.bytes);
      }
      console.log(`Evidence:         ${String(files.length)} files in ${exportDir}`);
    }
  }
} finally {
  await handle.close();
}
