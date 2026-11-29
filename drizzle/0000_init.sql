CREATE TABLE "analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"cache_key" text NOT NULL,
	"source_url" text,
	"normalized_url" text,
	"extraction_source" text NOT NULL,
	"model" text NOT NULL,
	"title" text NOT NULL,
	"company" text,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analyses_slug_unique" UNIQUE("slug"),
	CONSTRAINT "analyses_cache_key_unique" UNIQUE("cache_key")
);
--> statement-breakpoint
CREATE INDEX "analyses_normalized_url_idx" ON "analyses" USING btree ("normalized_url");