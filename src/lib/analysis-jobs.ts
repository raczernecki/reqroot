import { and, eq, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import type { PublicError } from "./errors";

const { analysisJobs } = schema;

/**
 * Budżet czasu zadania. Funkcja na Vercelu ma maxDuration = 300 s (limit planu Hobby z Fluid compute),
 * a after() dzieli ten sam limit. Kończymy sami wcześniej, żeby zdążyć zapisać "failed" z czytelnym
 * komunikatem, zamiast dać się ubić platformie w połowie (wtedy nikt by już statusu nie zmienił).
 */
export const JOB_DEADLINE_MS = 280_000;

/**
 * Siatka bezpieczeństwa: gdyby funkcja i tak zginęła (crash, restart), zadanie zostałoby "pending" na zawsze.
 * Po tym czasie od utworzenia uznajemy je za martwe. Musi być > maxDuration, żeby nie zabić żywego zadania.
 */
export const STALE_AFTER_MS = 330_000;

export const TIMEOUT_ERROR: PublicError = {
  status: 504,
  code: "timeout",
  error: "Analiza trwała zbyt długo. Spróbuj ponownie albo wklej samą treść ogłoszenia (krótszy tekst = szybciej).",
};

export type JobView = {
  id: string;
  status: schema.AnalysisJobStatus;
  slug: string | null;
  code: string | null;
  error: string | null;
};

const view = {
  id: analysisJobs.id,
  status: analysisJobs.status,
  slug: analysisJobs.analysisSlug,
  code: analysisJobs.errorCode,
  error: analysisJobs.error,
};

/** Martwe zadania danego użytkownika → failed/timeout. Zwalnia też indeks "jedno pending na ogłoszenie". */
async function expireStale(userId: string) {
  const cutoff = new Date(Date.now() - STALE_AFTER_MS);
  await db()
    .update(analysisJobs)
    .set({ status: "failed", errorCode: TIMEOUT_ERROR.code, error: TIMEOUT_ERROR.error, updatedAt: new Date() })
    .where(and(eq(analysisJobs.userId, userId), eq(analysisJobs.status, "pending"), lt(analysisJobs.createdAt, cutoff)));
}

/**
 * Zakłada zadanie albo zwraca już trwające dla tego samego ogłoszenia (idempotencja).
 * `created: false` znaczy "ktoś (np. drugie kliknięcie) już to liczy": wołający NIE odpala drugiego LLM-a.
 */
export async function startJob(userId: string, cacheKey: string): Promise<{ id: string; created: boolean }> {
  await expireStale(userId);
  // ON CONFLICT DO NOTHING łapie konflikt z indeksem częściowym analysis_jobs_pending_uq.
  // To baza rozstrzyga wyścig dwóch równoległych żądań, nie kod aplikacji (check-then-insert byłby dziurawy).
  const [inserted] = await db().insert(analysisJobs).values({ userId, cacheKey }).onConflictDoNothing().returning({ id: analysisJobs.id });
  if (inserted) return { id: inserted.id, created: true };
  const [pending] = await db()
    .select({ id: analysisJobs.id })
    .from(analysisJobs)
    .where(and(eq(analysisJobs.userId, userId), eq(analysisJobs.cacheKey, cacheKey), eq(analysisJobs.status, "pending")))
    .limit(1);
  if (!pending) throw new Error("Nie udało się założyć zadania analizy");
  return { id: pending.id, created: false };
}

// Przejścia stanu tylko z "pending": pierwszy stan końcowy wygrywa (np. timeout nie zostanie nadpisany).
async function finish(id: string, patch: Partial<typeof analysisJobs.$inferInsert>) {
  await db()
    .update(analysisJobs)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(analysisJobs.id, id), eq(analysisJobs.status, "pending")));
}

/**
 * Status zadania, tylko dla właściciela. Cudze albo nieistniejące → null (route zwraca 404, nie 403:
 * nie zdradzamy, że takie id istnieje).
 */
export async function getJob(userId: string, id: string): Promise<JobView | null> {
  await expireStale(userId);
  const [row] = await db()
    .select(view)
    .from(analysisJobs)
    .where(and(eq(analysisJobs.id, id), eq(analysisJobs.userId, userId)))
    .limit(1);
  return row ?? null;
}

class DeadlineError extends Error {}

/**
 * Wykonuje zadanie z limitem czasu i zapisuje wynik. Nigdy nie rzuca: działa w after(),
 * gdzie nie ma już komu oddać wyjątku, więc każdy błąd musi skończyć jako status "failed".
 *
 * @param task      właściwa praca; zwraca slug gotowej analizy
 * @param toError   mapuje wyjątek na bezpieczny komunikat (bez stack trace'ów w bazie i UI)
 */
export async function runJob(
  id: string,
  task: () => Promise<string>,
  toError: (err: unknown) => PublicError,
  deadlineMs = JOB_DEADLINE_MS,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineError()), deadlineMs);
  });
  try {
    // Promise.race nie przerywa samego zapytania do LLM (to wymagałoby AbortSignal w porcie StructuredLLM),
    // ale pozwala zapisać status, zanim platforma ubije funkcję. Funkcja i tak zaraz się kończy.
    const slug = await Promise.race([task(), deadline]);
    await finish(id, { status: "done", analysisSlug: slug });
  } catch (err) {
    const pub = err instanceof DeadlineError ? TIMEOUT_ERROR : toError(err);
    console.error(`[analyze-job] id=${id} code=${pub.code} msg=${pub.error}`, err);
    try {
      await finish(id, { status: "failed", errorCode: pub.code, error: pub.error });
    } catch (dbErr) {
      // Baza też padła: zadanie zostanie "pending" i wygaśnie po STALE_AFTER_MS.
      console.error(`[analyze-job] id=${id} nie zapisano statusu failed`, dbErr);
    }
  } finally {
    clearTimeout(timer);
  }
}
