import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type DbHandle } from './client';
import { auctions, auditLog, bidAttempts, bidAttemptSeals, bids, evidenceStamps } from './schema';
import {
  attemptLink,
  chainedBid,
  createAuctionFixture,
  dbError,
  sha256Hex,
} from './testing/fixtures';

let handle: DbHandle;

beforeAll(() => {
  handle = createDb(inject('databaseUrl'), { max: 4 });
});
afterAll(async () => {
  await handle.close();
});

describe('bids table is append-only', () => {
  async function auctionWithTwoBids() {
    const f = await createAuctionFixture(handle.db);
    const genesis = sha256Hex(f.auction.id);
    const b1 = await f.repos.bids.append(
      chainedBid(f.auction.id, f.registration.id, 1, genesis, 10_000_000n),
    );
    const b2 = await f.repos.bids.append(
      chainedBid(f.auction.id, f.registration.id, 2, b1.hash, 10_100_000n),
    );
    return { ...f, b1, b2 };
  }

  it('accepts a correctly chained insert', async () => {
    const { b1, b2, repos, auction } = await auctionWithTwoBids();
    expect(b1.seq).toBe(1);
    expect(b2.prevHash).toBe(b1.hash);
    const all = await repos.bids.listByAuction(auction.id);
    expect(all.map((b) => b.amountCents)).toEqual([10_000_000n, 10_100_000n]);
  });

  it('blocks UPDATE of any bid column', async () => {
    const { b1 } = await auctionWithTwoBids();
    const msg = await dbError(
      handle.db.execute(sql`UPDATE ${bids} SET amount_cents = 1 WHERE id = ${b1.id}`),
    );
    expect(msg).toMatch(/UPDATE on table "bids" is not allowed: table is append-only/);

    const reread = await handle.db.execute<{ amount_cents: string }>(
      sql`SELECT amount_cents FROM ${bids} WHERE id = ${b1.id}`,
    );
    expect(reread[0]?.amount_cents).toBe('10000000');
  });

  it('blocks UPDATE of server_time and hash (tampering)', async () => {
    const { b1 } = await auctionWithTwoBids();
    expect(
      await dbError(
        handle.db.execute(
          sql`UPDATE ${bids} SET server_time = now() - interval '1 hour' WHERE id = ${b1.id}`,
        ),
      ),
    ).toMatch(/append-only/);
    expect(
      await dbError(
        handle.db.execute(sql`UPDATE ${bids} SET hash = ${sha256Hex('x')} WHERE id = ${b1.id}`),
      ),
    ).toMatch(/append-only/);
  });

  it('blocks DELETE', async () => {
    const { b2 } = await auctionWithTwoBids();
    const msg = await dbError(handle.db.execute(sql`DELETE FROM ${bids} WHERE id = ${b2.id}`));
    expect(msg).toMatch(/DELETE on table "bids" is not allowed: table is append-only/);
  });

  it('blocks TRUNCATE', async () => {
    await auctionWithTwoBids();
    const msg = await dbError(handle.db.execute(sql`TRUNCATE ${bids} CASCADE`));
    expect(msg).toMatch(/TRUNCATE on table "bids" is not allowed/);
  });

  it('allows setting tsa_token exactly once, and nothing else alongside it', async () => {
    const { b1, repos } = await auctionWithTwoBids();

    expect(
      await dbError(
        handle.db.execute(
          sql`UPDATE ${bids} SET tsa_token = 'tok', amount_cents = 1 WHERE id = ${b1.id}`,
        ),
      ),
    ).toMatch(/append-only/);

    expect(await repos.bids.attachTsaToken(b1.id, 'token-1')).toBe(true);
    // Repository refuses silently once set …
    expect(await repos.bids.attachTsaToken(b1.id, 'token-2')).toBe(false);
    // … and the DB refuses a direct overwrite or clearing.
    expect(
      await dbError(
        handle.db.execute(sql`UPDATE ${bids} SET tsa_token = 'token-2' WHERE id = ${b1.id}`),
      ),
    ).toMatch(/append-only/);
    expect(
      await dbError(
        handle.db.execute(sql`UPDATE ${bids} SET tsa_token = NULL WHERE id = ${b1.id}`),
      ),
    ).toMatch(/append-only/);
  });

  it('rejects a gap in seq', async () => {
    const { b2, auction, registration, repos } = await auctionWithTwoBids();
    const msg = await dbError(
      repos.bids.append(chainedBid(auction.id, registration.id, 4, b2.hash, 10_300_000n)),
    );
    expect(msg).toMatch(/bid chain broken .* expected seq 3, got 4/);
  });

  it('rejects a prev_hash that does not match the previous bid', async () => {
    const { auction, registration, repos } = await auctionWithTwoBids();
    const msg = await dbError(
      repos.bids.append(
        chainedBid(auction.id, registration.id, 3, sha256Hex('forged'), 10_200_000n),
      ),
    );
    expect(msg).toMatch(/prev_hash does not match/);
  });

  it('rejects a first bid whose prev_hash is not sha256(auctionId)', async () => {
    const { auction, registration, repos } = await createAuctionFixture(handle.db);
    const msg = await dbError(
      repos.bids.append(chainedBid(auction.id, registration.id, 1, sha256Hex('nope'), 10_000_000n)),
    );
    expect(msg).toMatch(/prev_hash does not match/);
  });
});

describe('audit_log table is append-only', () => {
  async function entry() {
    const f = await createAuctionFixture(handle.db);
    return f.repos.auditLog.append({
      actorId: f.trusteeUser.id,
      entity: 'auction',
      entityId: f.auction.id,
      action: 'auction.published',
      before: { status: 'DRAFT' },
      after: { status: 'PUBLISHED' },
    });
  }

  it('accepts inserts', async () => {
    const row = await entry();
    expect(row.after).toEqual({ status: 'PUBLISHED' });
  });

  it('blocks UPDATE', async () => {
    const row = await entry();
    const msg = await dbError(
      handle.db.execute(sql`UPDATE ${auditLog} SET action = 'tampered' WHERE id = ${row.id}`),
    );
    expect(msg).toMatch(/UPDATE on table "audit_log" is not allowed: table is append-only/);
  });

  it('blocks DELETE', async () => {
    const row = await entry();
    const msg = await dbError(handle.db.execute(sql`DELETE FROM ${auditLog} WHERE id = ${row.id}`));
    expect(msg).toMatch(/DELETE on table "audit_log" is not allowed: table is append-only/);
  });

  it('blocks TRUNCATE', async () => {
    await entry();
    const msg = await dbError(handle.db.execute(sql`TRUNCATE ${auditLog}`));
    expect(msg).toMatch(/TRUNCATE on table "audit_log" is not allowed/);
  });
});

describe('bid_attempts table is append-only', () => {
  async function refusedAttempt() {
    const f = await createAuctionFixture(handle.db);
    const attempt = await f.repos.bidAttempts.appendChained(
      {
        auctionId: f.auction.id,
        userId: f.bidder.userId,
        registrationId: f.registration.id,
        kind: 'BID',
        amountCents: 1n,
        outcome: 'REFUSED',
        reasonCode: 'VALIDATION',
        reason: 'too low',
        receivedAt: new Date(),
      },
      attemptLink(f.auction.id),
    );
    return { ...f, attempt };
  }

  it('accepts inserts and lists them with the pseudonym', async () => {
    const { repos, auction, registration } = await refusedAttempt();
    const [row] = await repos.bidAttempts.listByAuction(auction.id);
    expect(row).toMatchObject({ outcome: 'REFUSED', pseudonym: registration.pseudonym });
  });

  it('blocks UPDATE and DELETE', async () => {
    const { attempt } = await refusedAttempt();
    expect(
      await dbError(
        handle.db.execute(sql`UPDATE ${bidAttempts} SET reason = 'ok' WHERE id = ${attempt.id}`),
      ),
    ).toMatch(/append-only/);
    expect(
      await dbError(handle.db.execute(sql`DELETE FROM ${bidAttempts} WHERE id = ${attempt.id}`)),
    ).toMatch(/append-only/);
  });

  it('an ACCEPTED attempt must reference its bid', async () => {
    const f = await createAuctionFixture(handle.db);
    expect(
      await dbError(
        f.repos.bidAttempts.appendChained(
          {
            auctionId: f.auction.id,
            userId: f.bidder.userId,
            kind: 'BID',
            outcome: 'ACCEPTED',
            receivedAt: new Date(),
          },
          attemptLink(f.auction.id),
        ),
      ),
    ).toMatch(/bid_attempts_outcome_consistent/);
  });
});

describe('bid_attempts chain', () => {
  const refused = (f: Awaited<ReturnType<typeof createAuctionFixture>>) => ({
    auctionId: f.auction.id,
    userId: f.bidder.userId,
    registrationId: f.registration.id,
    kind: 'BID' as const,
    amountCents: 1n,
    outcome: 'REFUSED' as const,
    reasonCode: 'VALIDATION',
    reason: 'too low',
    receivedAt: new Date(),
  });

  it('keeps concurrent attempts in one gapless chain', async () => {
    const f = await createAuctionFixture(handle.db);
    await Promise.all(
      Array.from({ length: 12 }, () =>
        f.repos.bidAttempts.appendChained(refused(f), attemptLink(f.auction.id)),
      ),
    );
    const rows = (await f.repos.bidAttempts.listByAuction(f.auction.id)).sort(
      (a, b) => a.seq - b.seq,
    );
    expect(rows.map((r) => r.seq)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    rows.slice(1).forEach((r, i) => {
      expect(r.prevHash).toBe(rows[i]?.hash);
    });
  });

  it('rejects a gap and a forged prev_hash', async () => {
    const f = await createAuctionFixture(handle.db);
    const genesis = sha256Hex(`bid_attempts:${f.auction.id}`);
    expect(
      await dbError(
        f.repos.bidAttempts.appendChained(refused(f), () => ({
          seq: 2,
          prevHash: genesis,
          hash: sha256Hex('x'),
        })),
      ),
    ).toMatch(/expected seq 1, got 2/);
    expect(
      await dbError(
        f.repos.bidAttempts.appendChained(refused(f), () => ({
          seq: 1,
          prevHash: sha256Hex('forged'),
          hash: sha256Hex('y'),
        })),
      ),
    ).toMatch(/prev_hash does not match/);
  });

  it('seals must name the real head hash and cannot be changed', async () => {
    const f = await createAuctionFixture(handle.db);
    const a = await f.repos.bidAttempts.appendChained(refused(f), attemptLink(f.auction.id));
    const seal = {
      auctionId: f.auction.id,
      upToSeq: 1,
      tsaToken: 'dG9rZW4=',
      sealedAt: new Date(),
    };
    expect(
      await dbError(f.repos.bidAttempts.appendSeal({ ...seal, headHash: sha256Hex('other') })),
    ).toMatch(/does not match attempt 1/);
    expect(await f.repos.bidAttempts.listUnsealedHeads(1000)).toContainEqual({
      auctionId: f.auction.id,
      seq: 1,
      hash: a.hash,
    });
    const row = await f.repos.bidAttempts.appendSeal({ ...seal, headHash: a.hash });
    expect(
      (await f.repos.bidAttempts.listUnsealedHeads(1000)).some((h) => h.auctionId === f.auction.id),
    ).toBe(false);
    expect(
      await dbError(handle.db.execute(sql`DELETE FROM ${bidAttemptSeals} WHERE id = ${row.id}`)),
    ).toMatch(/append-only/);
  });
});

describe('frozen auction rules', () => {
  it('are set once as sha256(snapshot) and cannot change afterwards', async () => {
    const f = await createAuctionFixture(handle.db, { frozenRules: false });
    const text = '{"v":1}';
    expect(
      await dbError(
        f.repos.auctions.update(f.auction.id, { rulesSnapshot: text, rulesHash: sha256Hex('x') }),
      ),
    ).toMatch(/is not sha256\(rules_snapshot\)/);
    await f.repos.auctions.update(f.auction.id, {
      rulesSnapshot: text,
      rulesHash: sha256Hex(text),
    });
    expect(
      await dbError(
        handle.db.execute(
          sql`UPDATE ${auctions} SET rules_snapshot = '{"v":2}' WHERE id = ${f.auction.id}`,
        ),
      ),
    ).toMatch(/cannot be changed/);
    // A started auction must have frozen rules, and bids need them.
    const g = await createAuctionFixture(handle.db, { frozenRules: false });
    expect(await dbError(g.repos.auctions.update(g.auction.id, { status: 'LIVE' }))).toMatch(
      /auctions_rules_frozen_once_started/,
    );
    expect(
      await dbError(
        g.repos.bids.append(
          chainedBid(g.auction.id, g.registration.id, 1, sha256Hex(g.auction.id), 1n),
        ),
      ),
    ).toMatch(/no frozen rules/);
    // Other columns stay editable.
    expect(await f.repos.auctions.update(f.auction.id, { closedReason: 'x' })).toBeTruthy();
  });
});

describe('evidence_stamps', () => {
  it('needs sha256(subject), is append-only and takes its TSA token once', async () => {
    const f = await createAuctionFixture(handle.db);
    const subject = `{"auctionId":"${f.auction.id}","v":1}`;
    const base = {
      auctionId: f.auction.id,
      kind: 'AUCTION_STARTED',
      subject,
      createdAt: new Date(),
    };
    expect(
      await dbError(f.repos.evidenceStamps.append({ ...base, subjectHash: '0'.repeat(64) })),
    ).toMatch(/not sha256/);
    const row = await f.repos.evidenceStamps.append({ ...base, subjectHash: sha256Hex(subject) });
    expect(row.seq).toBe(1);

    expect(
      await dbError(
        handle.db.execute(sql`UPDATE ${evidenceStamps} SET subject = '{}' WHERE id = ${row.id}`),
      ),
    ).toMatch(/append-only/);
    expect(await f.repos.evidenceStamps.attachTsaToken(row.id, 'dG9rZW4=')).toBe(true);
    expect(
      await dbError(
        handle.db.execute(
          sql`UPDATE ${evidenceStamps} SET tsa_token = 'eA==' WHERE id = ${row.id}`,
        ),
      ),
    ).toMatch(/append-only/);
    expect(
      await dbError(handle.db.execute(sql`DELETE FROM ${evidenceStamps} WHERE id = ${row.id}`)),
    ).toMatch(/append-only/);
  });
});
