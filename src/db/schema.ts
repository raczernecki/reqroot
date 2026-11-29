import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Analysis } from "@/lib/schema";

export const analyses = pgTable(
  "analyses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Publiczny, czytelny identyfikator w URL-u (/analiza/<slug>).
    slug: text("slug").notNull().unique(),
    // Klucz cache: sha256(wersja promptu + model + znormalizowana treść).
    // UNIQUE chroni też przed wyścigiem dwóch równoległych żądań.
    cacheKey: text("cache_key").notNull().unique(),
    sourceUrl: text("source_url"),
    normalizedUrl: text("normalized_url"),
    extractionSource: text("extraction_source").notNull(), // json-ld | readability | pasted
    model: text("model").notNull(),
    title: text("title").notNull(),
    company: text("company"),
    // Cała analiza jako JSONB: schemat ewoluuje szybko, a i tak czytamy ją w całości.
    data: jsonb("data").$type<Analysis>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // TODO (multiuser): userId uuid references users(id).
  },
  (t) => [index("analyses_normalized_url_idx").on(t.normalizedUrl)],
);

export type AnalysisRow = typeof analyses.$inferSelect;
