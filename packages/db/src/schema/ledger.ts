// Append-only tables (court evidence). UPDATE/DELETE/TRUNCATE are blocked by triggers,
// see drizzle/*_append_only_triggers.sql.
import { sql } from 'drizzle-orm';
import {
  char,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uuid,
  bigserial,
  smallint,
} from 'drizzle-orm/pg-core';
import { cents, id, tstz } from './_common';
import { users } from './auth';
import { auctionRegistrations, auctions } from './domain';
import { bidAttemptOutcome, bidKind, notificationChannel, notificationStatus } from './enums';

export const bids = pgTable(
  'bids',
  {
    id: id(),
    auctionId: uuid()
      .notNull()
      .references(() => auctions.id, { onDelete: 'restrict' }),
    registrationId: uuid()
      .notNull()
      .references(() => auctionRegistrations.id, { onDelete: 'restrict' }),
    /** 1-based, gapless per auction. */
    seq: integer().notNull(),
    amountCents: cents().notNull(),
    kind: bidKind().notNull().default('BID'),
    /** Server time at placement — the only authoritative time. */
    serverTime: tstz().notNull().defaultNow(),
    /** sha256 hex of the previous bid (genesis: sha256(auctionId)). */
    prevHash: char({ length: 64 }).notNull(),
    /** sha256(prevHash | auctionId | bidderPseudonym | amountCents | serverTimeISO | seq) */
    hash: char({ length: 64 }).notNull().unique(),
    /** RFC 3161 timestamp token (base64), filled asynchronously by the worker exactly once. */
    tsaToken: text(),
    /** Client-generated key; a repeated submit with the same key returns the original bid. */
    idempotencyKey: uuid(),
    /** Format of the hashed text (docs/evidence-format.md). 1 = the only format so far. */
    hashVersion: smallint().notNull(),
  },
  (t) => [
    unique('bids_auction_seq_unique').on(t.auctionId, t.seq),
    unique('bids_registration_idempotency_unique').on(t.registrationId, t.idempotencyKey),
    index().on(t.registrationId),
    // The worker's timestamping poll: only bids still waiting for a TSA token (a small set).
    index('bids_missing_tsa_idx')
      .on(t.serverTime)
      .where(sql`${t.tsaToken} IS NULL`),
    check('bids_seq_positive', sql`${t.seq} > 0`),
    check('bids_hash_version_known', sql`${t.hashVersion} = 1`),
    check('bids_amount_positive', sql`${t.amountCents} > 0`),
    check('bids_hash_hex', sql`${t.hash} ~ '^[0-9a-f]{64}$' AND ${t.prevHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

/**
 * Every bid submission that reached the engine, accepted or refused, with request metadata.
 * Refusals (too late, too low, rate-limited, not eligible, ...) are kept so a bidder's claim
 * "my bid was refused" can be checked. Accepted rows point to the bid and are written in the
 * bid's transaction.
 */
export const bidAttempts = pgTable(
  'bid_attempts',
  {
    id: id(),
    auctionId: uuid()
      .notNull()
      .references(() => auctions.id, { onDelete: 'restrict' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    /** NULL when the user is not registered for the auction. */
    registrationId: uuid().references(() => auctionRegistrations.id, { onDelete: 'restrict' }),
    kind: bidKind().notNull(),
    /** Amount bid, or the price the bidder confirmed (ACCEPT / PREEMPTION_MATCH). */
    amountCents: cents(),
    outcome: bidAttemptOutcome().notNull(),
    bidId: uuid().references(() => bids.id, { onDelete: 'restrict' }),
    /** DomainError code (CONFLICT, VALIDATION, RATE_LIMITED, ...) of a refusal. */
    reasonCode: text(),
    /** Message shown to the bidder. */
    reason: text(),
    /** Server time the request was received. */
    receivedAt: tstz().notNull(),
    ipAddress: text(),
    userAgent: text(),
    idempotencyKey: uuid(),
    /** Hash chain per auction, like bids (DB trigger enforces continuity). */
    seq: integer().notNull(),
    prevHash: char({ length: 64 }).notNull(),
    hash: char({ length: 64 }).notNull().unique(),
  },
  (t) => [
    index().on(t.auctionId, t.receivedAt),
    unique('bid_attempts_auction_seq_unique').on(t.auctionId, t.seq),
    check(
      'bid_attempts_hash_hex',
      sql`${t.hash} ~ '^[0-9a-f]{64}$' AND ${t.prevHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'bid_attempts_outcome_consistent',
      sql`(${t.outcome} = 'ACCEPTED') = (${t.bidId} IS NOT NULL)`,
    ),
  ],
);

/**
 * Trusted time-stamps over the head of an auction's attempt chain. The worker seals each new
 * head, so refused attempts (also those after the last bid) are covered by a TSA time-stamp.
 * Insert-only (DB trigger).
 */
export const bidAttemptSeals = pgTable(
  'bid_attempt_seals',
  {
    id: id(),
    auctionId: uuid()
      .notNull()
      .references(() => auctions.id, { onDelete: 'restrict' }),
    /** The chain is sealed up to and including this attempt. */
    upToSeq: integer().notNull(),
    /** Hash of attempt `upToSeq`; the time-stamp covers exactly these 32 bytes. */
    headHash: char({ length: 64 }).notNull(),
    /** RFC 3161 TimeStampToken (base64). */
    tsaToken: text().notNull(),
    sealedAt: tstz().notNull(),
  },
  (t) => [unique('bid_attempt_seals_auction_seq_unique').on(t.auctionId, t.upToSeq)],
);

/**
 * Trusted time-stamps of auction events (court evidence): the start with the frozen rules, each
 * close (pre-emption opened, ended, unsuccessful), a trustee's stop or cancel, and the sealed
 * report. `subject` is the exact canonical JSON that is time-stamped (docs/evidence-format.md);
 * it names the bid and attempt chain heads at that moment. Insert-only; the worker attaches
 * `tsa_token` exactly once.
 */
export const evidenceStamps = pgTable(
  'evidence_stamps',
  {
    id: id(),
    auctionId: uuid()
      .notNull()
      .references(() => auctions.id, { onDelete: 'restrict' }),
    /** 1-based, gapless per auction. */
    seq: integer().notNull(),
    kind: text().notNull(),
    subject: text().notNull(),
    /** sha256(subject); the time-stamp covers exactly these 32 bytes. */
    subjectHash: char({ length: 64 }).notNull().unique(),
    tsaToken: text(),
    createdAt: tstz().notNull(),
  },
  (t) => [
    unique('evidence_stamps_auction_seq_unique').on(t.auctionId, t.seq),
    index('evidence_stamps_missing_tsa_idx')
      .on(t.createdAt)
      .where(sql`${t.tsaToken} IS NULL`),
    check(
      'evidence_stamps_kind',
      sql`${t.kind} IN ('AUCTION_STARTED', 'PHASE_CLOSED', 'TRUSTEE_ACTION', 'REPORT_SEALED')`,
    ),
  ],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: bigserial({ mode: 'bigint' }).primaryKey(),
    /** NULL = system / worker. */
    actorId: uuid().references(() => users.id, { onDelete: 'restrict' }),
    entity: text().notNull(),
    entityId: text().notNull(),
    action: text().notNull(),
    before: jsonb(),
    after: jsonb(),
    at: tstz().notNull().defaultNow(),
  },
  (t) => [index().on(t.entity, t.entityId), index().on(t.actorId)],
);

/** Transactional outbox: rows are inserted with the business change, the worker delivers them. */
export const notificationsOutbox = pgTable(
  'notifications_outbox',
  {
    id: id(),
    channel: notificationChannel().notNull().default('EMAIL'),
    template: text().notNull(),
    recipient: text().notNull(),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    status: notificationStatus().notNull().default('PENDING'),
    attempts: integer().notNull().default(0),
    lastError: text(),
    /** Do not deliver before this time (retry backoff / scheduled sends). */
    availableAt: tstz().notNull().defaultNow(),
    /** Optional idempotency key; a duplicate enqueue is ignored. */
    dedupeKey: text().unique('notifications_outbox_dedupe_key_unique'),
    sentAt: tstz(),
    createdAt: tstz().notNull().defaultNow(),
    updatedAt: tstz()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index().on(t.status, t.availableAt)],
);
