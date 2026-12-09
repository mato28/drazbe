ALTER TYPE "public"."lot_type" ADD VALUE 'VEHICLE';--> statement-breakpoint
ALTER TYPE "public"."lot_type" ADD VALUE 'EQUIPMENT';--> statement-breakpoint
ALTER TYPE "public"."lot_type" ADD VALUE 'INVENTORY';--> statement-breakpoint
ALTER TYPE "public"."lot_type" ADD VALUE 'OTHER';--> statement-breakpoint
ALTER TYPE "public"."sale_status" ADD VALUE 'HANDED_OVER' BEFORE 'DEFAULTED';--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "manufacturer" text;--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "manufacture_year" integer;--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "mileage_km" integer;--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "vin" text;--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "first_registration" date;--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "serial_number" text;--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "quantity" numeric(14, 3);--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "unit" text;--> statement-breakpoint
ALTER TABLE "lots" ADD COLUMN "storage_location" text;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "handed_over_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_movable_numbers" CHECK (("lots"."manufacture_year" IS NULL OR "lots"."manufacture_year" BETWEEN 1900 AND 2100)
        AND ("lots"."mileage_km" IS NULL OR "lots"."mileage_km" >= 0)
        AND ("lots"."quantity" IS NULL OR "lots"."quantity" > 0));