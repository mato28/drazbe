CREATE TABLE "evidence_stamps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auction_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"subject_hash" char(64) NOT NULL,
	"tsa_token" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "evidence_stamps_subjectHash_unique" UNIQUE("subject_hash"),
	CONSTRAINT "evidence_stamps_auction_seq_unique" UNIQUE("auction_id","seq"),
	CONSTRAINT "evidence_stamps_kind" CHECK ("evidence_stamps"."kind" IN ('AUCTION_STARTED', 'PHASE_CLOSED', 'TRUSTEE_ACTION', 'REPORT_SEALED'))
);
--> statement-breakpoint
ALTER TABLE "evidence_stamps" ADD CONSTRAINT "evidence_stamps_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evidence_stamps_missing_tsa_idx" ON "evidence_stamps" USING btree ("created_at") WHERE "evidence_stamps"."tsa_token" IS NULL;--> statement-breakpoint
-- evidence_stamps: insert-only; subject_hash must be sha256(subject); the only update is
-- attaching tsa_token once (NULL -> value) with every other column unchanged.
CREATE OR REPLACE FUNCTION evidence_stamps_guard_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.subject_hash <> encode(sha256(convert_to(NEW.subject, 'UTF8')), 'hex') THEN
    RAISE EXCEPTION 'evidence stamp subject_hash is not sha256(subject)' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER evidence_stamps_before_insert
  BEFORE INSERT ON evidence_stamps
  FOR EACH ROW EXECUTE FUNCTION evidence_stamps_guard_insert();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION evidence_stamps_guard_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.tsa_token IS NULL
     AND NEW.tsa_token IS NOT NULL
     AND (to_jsonb(NEW) - 'tsa_token') = (to_jsonb(OLD) - 'tsa_token') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'UPDATE on table "evidence_stamps" is not allowed: table is append-only'
    USING ERRCODE = 'P0001', HINT = 'Only setting tsa_token once (from NULL) is permitted.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER evidence_stamps_append_only_update
  BEFORE UPDATE ON evidence_stamps
  FOR EACH ROW EXECUTE FUNCTION evidence_stamps_guard_update();
--> statement-breakpoint
CREATE TRIGGER evidence_stamps_append_only_delete
  BEFORE DELETE ON evidence_stamps
  FOR EACH ROW EXECUTE FUNCTION forbid_append_only_mutation();
--> statement-breakpoint
CREATE TRIGGER evidence_stamps_append_only_truncate
  BEFORE TRUNCATE ON evidence_stamps
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_append_only_mutation();
