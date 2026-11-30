CREATE TABLE "analysis_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"cache_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"analysis_slug" text,
	"error_code" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analysis_jobs" ADD CONSTRAINT "analysis_jobs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "analysis_jobs_pending_uq" ON "analysis_jobs" USING btree ("user_id","cache_key") WHERE "analysis_jobs"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "analysis_jobs_user_created_idx" ON "analysis_jobs" USING btree ("user_id","created_at");