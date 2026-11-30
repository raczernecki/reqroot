import { sql } from "drizzle-orm";
import { boolean, customType, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { CompanyResearch, DeepDive, Grade, QuestionBank } from "@/lib/schema";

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
    // Brak userId celowo: analiza to wspólny cache wyniku LLM dla danej treści ogłoszenia.
    // Własność trzyma tabela user_analyses (zob. docs/case-study-10-isolation.md).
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

// Bank pytań i fiszek dla analizy (jeden na wersję promptu).
export const questionBanks = pgTable(
  "question_banks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    analysisId: uuid("analysis_id").notNull().references(() => analyses.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    data: jsonb("data").$type<QuestionBank>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("question_banks_analysis_version_uq").on(t.analysisId, t.promptVersion)],
);

// Historia odpowiedzi i ocen: zalążek "pamięci umiejętności" (słabe tematy, postęp w czasie).
// Odpowiedzi są prywatne (w przeciwieństwie do wspólnego banku pytań), więc mają userId.
export const answerAttempts = pgTable(
  "answer_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    analysisId: uuid("analysis_id").notNull().references(() => analyses.id, { onDelete: "cascade" }),
    // Nullable tylko dla wierszy sprzed kont; migracja przypisuje je adminowi (ADMIN_EMAIL).
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    questionRef: text("question_ref").notNull(), // np. "bank:12", "analysis:3"
    topic: text("topic"),
    userAnswer: text("user_answer").notNull(),
    score: integer("score").notNull(),
    grade: jsonb("grade").$type<Grade>().notNull(),
    model: text("model").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("answer_attempts_analysis_idx").on(t.analysisId, t.createdAt),
    index("answer_attempts_user_analysis_idx").on(t.userId, t.analysisId),
  ],
);

// Research firmy ze źródłami z wyszukiwarki, generowany na żądanie ("Zbadaj firmę").
export const companyResearch = pgTable(
  "company_research",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    analysisId: uuid("analysis_id").notNull().references(() => analyses.id, { onDelete: "cascade" }),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    data: jsonb("data").$type<CompanyResearch>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("company_research_analysis_version_uq").on(t.analysisId, t.promptVersion)],
);

// --- Konta użytkowników (Better Auth) ---------------------------------------
// Kształt tabel dyktuje Better Auth (zob. docs/case-study-09-auth.md). Nazwy w liczbie mnogiej
// (usePlural w adapterze), bo "user" to słowo zastrzeżone w Postgresie i wymagałoby cudzysłowów.
// Identyfikatory to tekst: Better Auth generuje własne, losowe ID (nie uuid).

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  // Email zawsze zapisujemy małymi literami (Better Auth normalizuje), więc zwykły UNIQUE wystarcza.
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    // Token z cookie. Kto ma token, ten ma sesję, więc cookie jest HttpOnly + Secure.
    token: text("token").notNull().unique(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

// Konto = sposób logowania. Dla email+hasło providerId = "credential", a hash hasła siedzi w `password`.
// Dzięki temu dołożenie później logowania przez Google/GitHub to nowy wiersz, nie zmiana schematu.
export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

// Jednorazowe tokeny: weryfikacja emaila i reset hasła (z datą ważności).
export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

// Własność analiz: kto ma daną analizę na swojej liście. Wiele-do-wielu, bo dwie osoby mogą
// wkleić to samo ogłoszenie: wynik LLM liczymy raz (cache po treści), a każdy dostaje swój wiersz tutaj.
export const userAnalyses = pgTable(
  "user_analyses",
  {
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    analysisId: uuid("analysis_id").notNull().references(() => analyses.id, { onDelete: "cascade" }),
    // Kiedy TEN użytkownik dodał analizę (lista historii sortuje po tym, nie po dacie wyniku z cache).
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Klucz złożony = brak duplikatów i od razu indeks pod sprawdzenie dostępu (user_id, analysis_id).
    primaryKey({ columns: [t.userId, t.analysisId] }),
    index("user_analyses_user_created_idx").on(t.userId, t.createdAt),
  ],
);

// Drizzle nie ma wbudowanego typu bytea, więc definiujemy własny (Postgres ↔ Buffer).
// Do bazy wysyłamy Buffer: neon-http sam koduje go jako tekst "\x<hex>" (parametry idą w JSON-ie),
// a PGlite/pg wysyłają go binarnie. Z bazy przychodzi Buffer/Uint8Array albo tekst hex, więc obsługujemy oba.
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array | string }>({
  dataType: () => "bytea",
  fromDriver: (v) => (typeof v === "string" ? Buffer.from(v.replace(/^\\x/, ""), "hex") : Buffer.from(v)),
});

// CV użytkownika: jedno na konto (user_id = klucz główny, nowe wgranie podmienia stare).
// Plik w Postgresie, nie w Blob: przy limicie 4 MB to prostsze, a usunięcie konta (ON DELETE CASCADE)
// kasuje CV w tej samej operacji, co ułatwia prawo do usunięcia danych z RODO.
// Gotcha: SELECT * na tej tabeli ciągnie megabajty; wybieraj kolumny jawnie (bez `data`), gdy plik niepotrzebny.
export const userCvs = pgTable("user_cvs", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  data: bytea("data").notNull(),
  // Wyciągnięty tekst: pod przyszły profil kompetencji. Na razie NIE trafia do żadnego modelu (RODO).
  text: text("text").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

// Zadania analizy w tle (POST /api/analyze zwraca od razu jobId, a generowanie leci w after()).
// Osobna tabela zamiast statusu w `analyses`: wiersz analizy zostaje niezmiennikiem "zawsze kompletny",
// więc historia, trening i pogłębienia nie muszą obsługiwać stanu "jeszcze się liczy".
// Treści ogłoszenia tu NIE trzymamy: żyje tylko w pamięci funkcji na czas generowania.
export type AnalysisJobStatus = "pending" | "done" | "failed";

export const analysisJobs = pgTable(
  "analysis_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    cacheKey: text("cache_key").notNull(),
    status: text("status").$type<AnalysisJobStatus>().notNull().default("pending"),
    // Wypełniane po sukcesie: dokąd przekierować użytkownika.
    analysisSlug: text("analysis_slug"),
    // Po porażce: bezpieczny komunikat i kod (ten sam format co odpowiedzi błędów API).
    errorCode: text("error_code"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Indeks częściowy (partial unique index): najwyżej JEDNO trwające zadanie na użytkownika i ogłoszenie.
    // Podwójne kliknięcie "Analizuj" nie odpali dwóch kosztownych wywołań LLM, nawet przy wyścigu żądań.
    uniqueIndex("analysis_jobs_pending_uq").on(t.userId, t.cacheKey).where(sql`${t.status} = 'pending'`),
    index("analysis_jobs_user_created_idx").on(t.userId, t.createdAt),
  ],
);
