import { desc, eq } from "drizzle-orm";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { db, schema } from "@/db";
import type { Analysis } from "./schema";

const { analyses } = schema;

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
  return row ?? null;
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
