import { and, desc, eq, sql } from "drizzle-orm";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { db, schema } from "@/db";
import { upcastAnalysis, type Analysis, type CompanyResearch, type DeepDive, type Grade, type QuestionBank } from "./schema";

const { analyses, deepDives, questionBanks, answerAttempts, companyResearch, userAnalyses } = schema;

export async function findByCacheKey(key: string) {
  const [row] = await db().select({ id: analyses.id, slug: analyses.slug }).from(analyses).where(eq(analyses.cacheKey, key)).limit(1);
  return row ?? null;
}

export async function saveAnalysis(input: {
  slug: string;
  cacheKey: string;
  sourceUrl: string | null;
  normalizedUrl: string | null;
  extractionSource: string;
  model: string;
  companyUrl: string | null;
  data: Analysis;
}): Promise<{ id: string; slug: string }> {
  // ON CONFLICT DO NOTHING: jeśli równoległe żądanie zapisało to samo ogłoszenie
  // pierwsze, nie wybuchamy, tylko zwracamy istniejący wpis (idempotencja).
  const [inserted] = await db()
    .insert(analyses)
    .values({ ...input, title: input.data.title, company: input.data.company })
    .onConflictDoNothing({ target: analyses.cacheKey })
    .returning({ id: analyses.id, slug: analyses.slug });
  if (inserted) return inserted;
  const existing = await findByCacheKey(input.cacheKey);
  if (!existing) throw new Error("Nie udało się zapisać analizy");
  return existing;
}

/**
 * Dopisuje analizę do listy użytkownika (idempotentnie: drugi raz to samo ogłoszenie = brak zmian).
 * Wołane i przy nowej analizie, i przy trafieniu w cache: cache jest wspólny, własność osobna.
 */
export async function linkAnalysisToUser(userId: string, analysisId: string) {
  await db().insert(userAnalyses).values({ userId, analysisId }).onConflictDoNothing();
  revalidateTag(analysesListTag(userId), { expire: 0 });
}

// Analiza po zapisie jest niezmienna, więc może siedzieć w cache Next.js "na zawsze".
// Gdyby kiedyś doszła edycja/regeneracja: revalidateTag(`analysis:${slug}`).
// UWAGA: ta funkcja NIE sprawdza dostępu (wynik "use cache" jest wspólny dla wszystkich),
// dlatego nie jest eksportowana. Z zewnątrz tylko przez getOwnedAnalysis().
async function getAnalysisBySlugUnchecked(slug: string) {
  "use cache";
  cacheLife("max");
  cacheTag(`analysis:${slug}`);
  const [row] = await db().select().from(analyses).where(eq(analyses.slug, slug)).limit(1);
  if (!row) return null;
  return { ...row, data: upcastAnalysis(row.data) };
}

/** Czy użytkownik ma tę analizę na liście. Bez cache: to decyzja o dostępie, ma być zawsze świeża. */
export async function userOwnsAnalysis(userId: string, analysisId: string) {
  const [row] = await db()
    .select({ one: sql<number>`1` })
    .from(userAnalyses)
    .where(and(eq(userAnalyses.userId, userId), eq(userAnalyses.analysisId, analysisId)))
    .limit(1);
  return !!row;
}

/**
 * Jedyna droga do analizy po slugu: treść z cache + sprawdzenie własności.
 * Brak dostępu zwraca null tak samo jak brak analizy, a wołający odpowiada 404 (nie 403):
 * 403 zdradzałby, że analiza o takim slugu istnieje (ochrona przed IDOR i enumeracją).
 */
export async function getOwnedAnalysis(userId: string, slug: string) {
  const row = await getAnalysisBySlugUnchecked(slug);
  if (!row) return null;
  return (await userOwnsAnalysis(userId, row.id)) ? row : null;
}

// --- Pogłębienia -----------------------------------------------------------

export async function getDeepDives(analysisId: string, promptVersion: string) {
  "use cache";
  cacheLife("max");
  cacheTag(deepDivesTag(analysisId));
  return db()
    .select({ topicIndex: deepDives.topicIndex, data: deepDives.data })
    .from(deepDives)
    .where(and(eq(deepDives.analysisId, analysisId), eq(deepDives.promptVersion, promptVersion)));
}

export async function findDeepDive(analysisId: string, topicIndex: number, promptVersion: string) {
  const [row] = await db()
    .select({ data: deepDives.data })
    .from(deepDives)
    .where(and(eq(deepDives.analysisId, analysisId), eq(deepDives.topicIndex, topicIndex), eq(deepDives.promptVersion, promptVersion)))
    .limit(1);
  return row?.data ?? null;
}

export async function saveDeepDive(input: {
  analysisId: string;
  topicIndex: number;
  topic: string;
  model: string;
  promptVersion: string;
  data: DeepDive;
}): Promise<DeepDive> {
  const [inserted] = await db()
    .insert(deepDives)
    .values(input)
    .onConflictDoNothing()
    .returning({ data: deepDives.data });
  revalidateTag(deepDivesTag(input.analysisId), { expire: 0 });
  // Przy wyścigu (podwójne kliknięcie) zwracamy wersję, która trafiła do bazy pierwsza.
  return inserted?.data ?? (await findDeepDive(input.analysisId, input.topicIndex, input.promptVersion)) ?? input.data;
}

export function deepDivesTag(analysisId: string) {
  return `deep-dives:${analysisId}`;
}

export function analysesListTag(userId: string) {
  return `analyses:list:${userId}`;
}

/**
 * Historia analiz użytkownika, od ostatnio dodanej.
 * userId jest argumentem funkcji z "use cache", więc staje się częścią klucza cache:
 * każdy użytkownik ma osobny wpis, a tag per użytkownik pozwala unieważnić tylko jego listę.
 * Wybieramy tylko kolumny potrzebne na liście, bez ciężkiego JSONB `data`.
 */
export async function listAnalyses(userId: string, limit = 100) {
  "use cache";
  cacheLife("hours");
  cacheTag(analysesListTag(userId));
  return db()
    .select({
      slug: analyses.slug,
      title: analyses.title,
      company: analyses.company,
      model: analyses.model,
      sourceUrl: analyses.sourceUrl,
      createdAt: userAnalyses.createdAt,
    })
    .from(userAnalyses)
    .innerJoin(analyses, eq(analyses.id, userAnalyses.analysisId))
    .where(eq(userAnalyses.userId, userId))
    .orderBy(desc(userAnalyses.createdAt))
    .limit(limit);
}

// --- Bank pytań i próby odpowiedzi ---------------------------------------

export async function findQuestionBank(analysisId: string, promptVersion: string): Promise<QuestionBank | null> {
  const [row] = await db()
    .select({ data: questionBanks.data })
    .from(questionBanks)
    .where(and(eq(questionBanks.analysisId, analysisId), eq(questionBanks.promptVersion, promptVersion)))
    .limit(1);
  return row?.data ?? null;
}

export async function saveQuestionBank(input: { analysisId: string; model: string; promptVersion: string; data: QuestionBank }) {
  const [inserted] = await db().insert(questionBanks).values(input).onConflictDoNothing().returning({ data: questionBanks.data });
  return inserted?.data ?? (await findQuestionBank(input.analysisId, input.promptVersion)) ?? input.data;
}

export async function saveAttempt(input: {
  userId: string;
  analysisId: string;
  questionRef: string;
  topic: string | null;
  userAnswer: string;
  grade: Grade;
  model: string;
}) {
  await db().insert(answerAttempts).values({ ...input, score: Math.round(input.grade.score) });
}

/** Ostatnie wyniki użytkownika per pytanie: do pokazania postępu w treningu. */
export async function latestScores(userId: string, analysisId: string): Promise<Record<string, number>> {
  const rows = await db()
    .select({ ref: answerAttempts.questionRef, score: answerAttempts.score })
    .from(answerAttempts)
    .where(and(eq(answerAttempts.userId, userId), eq(answerAttempts.analysisId, analysisId)))
    .orderBy(answerAttempts.createdAt);
  // Późniejsze nadpisują wcześniejsze, więc zostaje ostatni wynik.
  return Object.fromEntries(rows.map((r) => [r.ref, r.score]));
}

// --- Research firmy ----------------------------------------------------------

export async function findCompanyResearch(analysisId: string, promptVersion: string) {
  const [row] = await db()
    .select({ data: companyResearch.data, createdAt: companyResearch.createdAt })
    .from(companyResearch)
    .where(and(eq(companyResearch.analysisId, analysisId), eq(companyResearch.promptVersion, promptVersion)))
    .limit(1);
  return row ?? null;
}

/** Wersja cache'owana do renderu strony; zapis unieważnia tag. */
export async function getCompanyResearch(analysisId: string, promptVersion: string) {
  "use cache";
  cacheLife("max");
  cacheTag(companyResearchTag(analysisId));
  return findCompanyResearch(analysisId, promptVersion);
}

export function companyResearchTag(analysisId: string) {
  return `company-research:${analysisId}`;
}

export async function saveCompanyResearch(input: { analysisId: string; model: string; promptVersion: string; data: CompanyResearch }) {
  const [inserted] = await db()
    .insert(companyResearch)
    .values(input)
    .onConflictDoNothing()
    .returning({ data: companyResearch.data, createdAt: companyResearch.createdAt });
  revalidateTag(companyResearchTag(input.analysisId), { expire: 0 });
  return inserted ?? (await findCompanyResearch(input.analysisId, input.promptVersion));
}

// --- Przejęcie analiz sprzed kont -------------------------------------------

/**
 * Przypisuje "osierocone" analizy (bez żadnego właściciela) i odpowiedzi bez userId danemu użytkownikowi.
 * Idempotentne: po pierwszym przebiegu sierot już nie ma, więc kolejne nic nie zmieniają.
 * Ta sama logika (w SQL) jest w scripts/migrate.mjs dla konta, które istniało przed tym wdrożeniem.
 */
export async function claimOrphans(userId: string) {
  await db().execute(sql`
    INSERT INTO user_analyses (user_id, analysis_id, created_at)
    SELECT ${userId}, a.id, a.created_at FROM analyses a
    WHERE NOT EXISTS (SELECT 1 FROM user_analyses ua WHERE ua.analysis_id = a.id)
    ON CONFLICT DO NOTHING`);
  await db().execute(sql`UPDATE answer_attempts SET user_id = ${userId} WHERE user_id IS NULL`);
  revalidateTag(analysesListTag(userId), { expire: 0 });
}
