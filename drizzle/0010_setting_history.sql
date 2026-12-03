CREATE TYPE "public"."setting_field" AS ENUM('reorder_point', 'bin_location');--> statement-breakpoint
CREATE TABLE "setting_change" (
	"branch_id" text,
	"changed_by_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"field" "setting_field" NOT NULL,
	"id" serial PRIMARY KEY NOT NULL,
	"new_value" text,
	"old_value" text,
	"product_id" integer NOT NULL,
	"source" "record_source" DEFAULT 'form' NOT NULL,
	CONSTRAINT "setting_change_changed" CHECK ("setting_change"."old_value" is distinct from "setting_change"."new_value"),
	CONSTRAINT "setting_change_default_is_reorder" CHECK ("setting_change"."branch_id" is not null or "setting_change"."field"::text = 'reorder_point')
);
--> statement-breakpoint
ALTER TABLE "setting_change" ADD CONSTRAINT "setting_change_branch_id_branch_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branch"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setting_change" ADD CONSTRAINT "setting_change_changed_by_id_user_id_fk" FOREIGN KEY ("changed_by_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setting_change" ADD CONSTRAINT "setting_change_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "setting_change_product_idx" ON "setting_change" USING btree ("product_id","id");