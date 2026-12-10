CREATE TABLE "bid_attempt_seals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auction_id" uuid NOT NULL,
	"up_to_seq" integer NOT NULL,
	"head_hash" char(64) NOT NULL,
	"tsa_token" text NOT NULL,
	"sealed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "bid_attempt_seals_auction_seq_unique" UNIQUE("auction_id","up_to_seq")
);
--> statement-breakpoint
ALTER TABLE "auctions" ADD COLUMN "rules_snapshot" text;--> statement-breakpoint
ALTER TABLE "auctions" ADD COLUMN "rules_hash" char(64);--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD COLUMN "seq" integer;--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD COLUMN "prev_hash" char(64);--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD COLUMN "hash" char(64);--> statement-breakpoint
-- Bids stored so far use hash format 1; new bids must state their format (no default).
ALTER TABLE "bids" ADD COLUMN "hash_version" smallint NOT NULL DEFAULT 1;--> statement-breakpoint
ALTER TABLE "bids" ALTER COLUMN "hash_version" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "bids" ADD CONSTRAINT "bids_hash_version_known" CHECK ("hash_version" IN (1, 2));--> statement-breakpoint
ALTER TABLE "bid_attempt_seals" ADD CONSTRAINT "bid_attempt_seals_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD CONSTRAINT "bid_attempts_hash_unique" UNIQUE("hash");--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD CONSTRAINT "bid_attempts_auction_seq_unique" UNIQUE("auction_id","seq");--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD CONSTRAINT "bid_attempts_hash_hex" CHECK ("hash" IS NULL OR ("hash" ~ '^[0-9a-f]{64}$' AND "prev_hash" ~ '^[0-9a-f]{64}$'));
--> statement-breakpoint

-- bid_attempts: every new attempt continues the auction's attempt chain (attempts recorded
-- before this migration have no seq/hash and stay outside it).
-- Genesis prev_hash = sha256('bid_attempts:' || auction_id).
CREATE OR REPLACE FUNCTION bid_attempts_guard_chain() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  last_seq  integer;
  last_hash text;
BEGIN
  IF NEW.seq IS NULL OR NEW.prev_hash IS NULL OR NEW.hash IS NULL THEN
    RAISE EXCEPTION 'bid attempt must be chained (seq, prev_hash, hash)' USING ERRCODE = 'P0001';
  END IF;

  SELECT a.seq, a.hash INTO last_seq, last_hash
  FROM bid_attempts a
  WHERE a.auction_id = NEW.auction_id AND a.seq IS NOT NULL
  ORDER BY a.seq DESC
  LIMIT 1;

  IF last_seq IS NULL THEN
    last_seq := 0;
    last_hash := encode(sha256(convert_to('bid_attempts:' || NEW.auction_id::text, 'UTF8')), 'hex');
  END IF;

  IF NEW.seq <> last_seq + 1 THEN
    RAISE EXCEPTION 'attempt chain broken for auction %: expected seq %, got %',
      NEW.auction_id, last_seq + 1, NEW.seq USING ERRCODE = 'P0001';
  END IF;
  IF NEW.prev_hash <> last_hash THEN
    RAISE EXCEPTION 'attempt chain broken for auction %: prev_hash does not match previous attempt',
      NEW.auction_id USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER bid_attempts_chain_before_insert
  BEFORE INSERT ON bid_attempts
  FOR EACH ROW EXECUTE FUNCTION bid_attempts_guard_chain();
--> statement-breakpoint

-- bid_attempt_seals: insert-only, and a seal must name the real hash of the attempt it seals.
CREATE OR REPLACE FUNCTION bid_attempt_seals_guard_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM bid_attempts a
    WHERE a.auction_id = NEW.auction_id AND a.seq = NEW.up_to_seq AND a.hash = NEW.head_hash
  ) THEN
    RAISE EXCEPTION 'seal for auction % does not match attempt %', NEW.auction_id, NEW.up_to_seq
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER bid_attempt_seals_before_insert
  BEFORE INSERT ON bid_attempt_seals
  FOR EACH ROW EXECUTE FUNCTION bid_attempt_seals_guard_insert();
--> statement-breakpoint
CREATE TRIGGER bid_attempt_seals_append_only_update_delete
  BEFORE UPDATE OR DELETE ON bid_attempt_seals
  FOR EACH ROW EXECUTE FUNCTION forbid_append_only_mutation();
--> statement-breakpoint
CREATE TRIGGER bid_attempt_seals_append_only_truncate
  BEFORE TRUNCATE ON bid_attempt_seals
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_append_only_mutation();
--> statement-breakpoint

-- auctions: the frozen rules are set once (rules_hash = sha256 of the exact snapshot text)
-- and never change afterwards.
CREATE OR REPLACE FUNCTION auctions_guard_frozen_rules() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.rules_hash IS NOT NULL THEN
    IF NEW.rules_hash IS DISTINCT FROM OLD.rules_hash
       OR NEW.rules_snapshot IS DISTINCT FROM OLD.rules_snapshot THEN
      RAISE EXCEPTION 'frozen rules of auction % cannot be changed', OLD.id USING ERRCODE = 'P0001';
    END IF;
  ELSIF NEW.rules_hash IS NOT NULL THEN
    IF NEW.rules_snapshot IS NULL
       OR NEW.rules_hash <> encode(sha256(convert_to(NEW.rules_snapshot, 'UTF8')), 'hex') THEN
      RAISE EXCEPTION 'rules_hash of auction % is not sha256(rules_snapshot)', NEW.id
        USING ERRCODE = 'P0001';
    END IF;
  ELSIF NEW.rules_snapshot IS NOT NULL THEN
    RAISE EXCEPTION 'rules_snapshot of auction % set without rules_hash', NEW.id USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER auctions_frozen_rules_before_update
  BEFORE UPDATE ON auctions
  FOR EACH ROW EXECUTE FUNCTION auctions_guard_frozen_rules();
