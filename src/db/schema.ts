import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { DeepDive } from "@/lib/schema";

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
    // Typ `unknown`: starsze wiersze mają inny kształt; przy odczycie przechodzą przez upcastAnalysis().
    data: jsonb("data").$type<unknown>().notNull(),
    // Strona firmy z JSON-LD ogłoszenia (nullable: dodane w v3, starsze wiersze jej nie mają).
    companyUrl: text("company_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // TODO (multiuser): userId uuid references users(id).
  },
  (t) => [index("analyses_normalized_url_idx").on(t.normalizedUrl)],
);

export type AnalysisRow = typeof analyses.$inferSelect;

// Pogłębienia tematów z planu nauki ("Rozwiń"), generowane na żądanie.
export const deepDives = pgTable(
  "deep_dives",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    analysisId: uuid("analysis_id").notNull().references(() => analyses.id, { onDelete: "cascade" }),
    topicIndex: integer("topic_index").notNull(),
    topic: text("topic").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    data: jsonb("data").$type<DeepDive>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Jedno pogłębienie na temat i wersję promptu; podbicie wersji pozwala wygenerować nowe.
  (t) => [uniqueIndex("deep_dives_topic_version_uq").on(t.analysisId, t.topicIndex, t.promptVersion)],
);

export type DeepDiveRow = typeof deepDives.$inferSelect;
