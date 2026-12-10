CREATE TABLE "document_signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"registration_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"signer_user_id" uuid NOT NULL,
	"signer_name" text NOT NULL,
	"method" text NOT NULL,
	"content_sha256" char(64) NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"signed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_signatures_registration_document_unique" UNIQUE("registration_id","document_id"),
	CONSTRAINT "document_signatures_method" CHECK ("document_signatures"."method" IN ('CLICK', 'SMS_OTP'))
);
--> statement-breakpoint
ALTER TABLE "document_signatures" ADD CONSTRAINT "document_signatures_registration_id_auction_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."auction_registrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signatures" ADD CONSTRAINT "document_signatures_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_signatures" ADD CONSTRAINT "document_signatures_signer_user_id_users_id_fk" FOREIGN KEY ("signer_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_signatures_registration_id_index" ON "document_signatures" USING btree ("registration_id");--> statement-breakpoint
-- Court evidence: signatures can only be inserted (see 0001_append_only_triggers.sql).
CREATE TRIGGER document_signatures_append_only_update_delete
  BEFORE UPDATE OR DELETE ON document_signatures
  FOR EACH ROW EXECUTE FUNCTION forbid_append_only_mutation();
--> statement-breakpoint
CREATE TRIGGER document_signatures_append_only_truncate
  BEFORE TRUNCATE ON document_signatures
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_append_only_mutation();
