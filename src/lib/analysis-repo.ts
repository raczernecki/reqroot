import { and, desc, eq } from "drizzle-orm";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { db, schema } from "@/db";
import { upcastAnalysis, type Analysis, type CompanyResearch, type DeepDive, type Grade, type QuestionBank } from "./schema";

const { analyses, deepDives, questionBanks, answerAttempts, companyResearch } = schema;

export async function findByCacheKey(key: string) {
  const [row] = await db().select({ slug: analyses.slug }).from(analyses).where(eq(analyses.cacheKey, key)).limit(1);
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
}): Promise<string> {
  // ON CONFLICT DO NOTHING: jeśli równoległe żądanie zapisało to samo ogłoszenie
  // pierwsze, nie wybuchamy, tylko zwracamy istniejący wpis (idempotencja).
  const [inserted] = await db()
    .insert(analyses)
    .values({ ...input, title: input.data.title, company: input.data.company })
    .onConflictDoNothing({ target: analyses.cacheKey })
    .returning({ slug: analyses.slug });
  if (inserted) {
    // Lista historii jest cache'owana; nowa analiza ma się pojawić od razu (expire: 0, bez stale).
    revalidateTag(ANALYSES_LIST_TAG, { expire: 0 });
    return inserted.slug;
  }
  const existing = await findByCacheKey(input.cacheKey);
  if (!existing) throw new Error("Nie udało się zapisać analizy");
  return existing.slug;
}

// Analiza po zapisie jest niezmienna, więc może siedzieć w cache Next.js "na zawsze".
// Gdyby kiedyś doszła edycja/regeneracja: revalidateTag(`analysis:${slug}`).
export async function getAnalysisBySlug(slug: string) {
  "use cache";
  cacheLife("max");
  cacheTag(`analysis:${slug}`);
  const [row] = await db().select().from(analyses).where(eq(analyses.slug, slug)).limit(1);
  if (!row) return null;
  return { ...row, data: upcastAnalysis(row.data) };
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

export const ANALYSES_LIST_TAG = "analyses:list";

/**
 * Historia analiz. Na razie jeden użytkownik (admin za Basic Auth).
 * TODO (multiuser): parametr userId + WHERE user_id = $1 i tag per użytkownik.
 * Wybieramy tylko kolumny potrzebne na liście, bez ciężkiego JSONB `data`.
 */
export async function listAnalyses(limit = 100) {
  "use cache";
  cacheLife("hours");
  cacheTag(ANALYSES_LIST_TAG);
  return db()
    .select({
      slug: analyses.slug,
      title: analyses.title,
      company: analyses.company,
      model: analyses.model,
      sourceUrl: analyses.sourceUrl,
      createdAt: analyses.createdAt,
    })
    .from(analyses)
    .orderBy(desc(analyses.createdAt))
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
  analysisId: string;
  questionRef: string;
  topic: string | null;
  userAnswer: string;
  grade: Grade;
  model: string;
}) {
  await db().insert(answerAttempts).values({ ...input, score: Math.round(input.grade.score) });
}

/** Ostatnie wyniki per pytanie: do pokazania postępu w treningu. */
export async function latestScores(analysisId: string): Promise<Record<string, number>> {
  const rows = await db()
    .select({ ref: answerAttempts.questionRef, score: answerAttempts.score })
    .from(answerAttempts)
    .where(eq(answerAttempts.analysisId, analysisId))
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
