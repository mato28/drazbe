CREATE TYPE "public"."bid_attempt_outcome" AS ENUM('ACCEPTED', 'REFUSED');--> statement-breakpoint
CREATE TABLE "bid_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auction_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"registration_id" uuid,
	"kind" "bid_kind" NOT NULL,
	"amount_cents" bigint,
	"outcome" "bid_attempt_outcome" NOT NULL,
	"bid_id" uuid,
	"reason_code" text,
	"reason" text,
	"received_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"idempotency_key" uuid,
	CONSTRAINT "bid_attempts_outcome_consistent" CHECK (("bid_attempts"."outcome" = 'ACCEPTED') = ("bid_attempts"."bid_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD CONSTRAINT "bid_attempts_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD CONSTRAINT "bid_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD CONSTRAINT "bid_attempts_registration_id_auction_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."auction_registrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bid_attempts" ADD CONSTRAINT "bid_attempts_bid_id_bids_id_fk" FOREIGN KEY ("bid_id") REFERENCES "public"."bids"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bid_attempts_auction_id_received_at_index" ON "bid_attempts" USING btree ("auction_id","received_at");--> statement-breakpoint
-- bid_attempts is court evidence: INSERT only (see 0001_append_only_triggers.sql).
CREATE TRIGGER bid_attempts_append_only_update_delete
  BEFORE UPDATE OR DELETE ON bid_attempts
  FOR EACH ROW EXECUTE FUNCTION forbid_append_only_mutation();
--> statement-breakpoint
CREATE TRIGGER bid_attempts_append_only_truncate
  BEFORE TRUNCATE ON bid_attempts
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_append_only_mutation();
