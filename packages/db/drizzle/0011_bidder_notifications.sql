ALTER TABLE "bidder_profiles" ADD COLUMN "notify_outbid" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "bidder_profiles" ADD COLUMN "notify_ending_soon" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "bidder_profiles" ADD COLUMN "notify_categories" "lot_type"[] DEFAULT '{}'::lot_type[] NOT NULL;