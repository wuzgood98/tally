CREATE TYPE "public"."record_source" AS ENUM('form', 'ask');--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "ask_tally_drafts_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "ask_tally_drafts_enabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "ask_tally_drafts_enabled_by_id" text;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "ask_tally_drafts_disabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "ask_tally_drafts_disabled_by_id" text;--> statement-breakpoint
ALTER TABLE "purchase_order" ADD COLUMN "source" "record_source" DEFAULT 'form' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_request" ADD COLUMN "source" "record_source" DEFAULT 'form' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_ask_tally_drafts_enabled_by_id_user_id_fk" FOREIGN KEY ("ask_tally_drafts_enabled_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_ask_tally_drafts_disabled_by_id_user_id_fk" FOREIGN KEY ("ask_tally_drafts_disabled_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;