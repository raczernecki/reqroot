import { after, NextResponse } from "next/server";
import { z } from "zod";
import { fetchJob, FetchJobError } from "@/lib/fetch-job";
import { analyzeJob, analysisModelId } from "@/lib/analyze";
import { cacheKey, makeSlug, normalizeUrl } from "@/lib/cache-key";
import { checkRateLimit } from "@/lib/rate-limit";
import { apiUser, unauthorized } from "@/lib/session";
import { findByCacheKey, linkAnalysisToUser, saveAnalysis } from "@/lib/analysis-repo";
import { toPublicError, type Stage } from "@/lib/errors";
import { runJob, startJob } from "@/lib/analysis-jobs";

// Generowanie (v3: pytania z odpowiedziami) trwa dłużej niż 2 min, więc nie trzymamy żądania otwartego:
// odpowiadamy od razu jobId, a LLM liczy w after(). after() dzieli ten limit czasu z żądaniem,
// stąd 300 s (maksimum planu Hobby przy Fluid compute). Zob. docs/case-study-12-background-jobs.md.
export const maxDuration = 300;

const Body = z.union([
  z.object({ url: z.url() }),
  z.object({ text: z.string().min(200).max(50_000), title: z.string().max(300).optional() }),
]);

export async function POST(req: Request) {
  // Defense in depth: proxy już odrzuca anonimów, ale route sprawdza sam (potrzebuje też userId).
  const user = await apiUser(req);
  if (!user) return unauthorized();
  // Limit per użytkownik, nie per IP: IP bywa wspólne (biuro, NAT) i łatwo je zmienić.
  const rl = await checkRateLimit(user.id);
  if (!rl.ok) {
    return NextResponse.json({ error: rl.reason }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Podaj URL albo treść ogłoszenia" }, { status: 400 });

  // Śledzimy etap, żeby błąd w logach i w UI mówił, GDZIE coś padło.
  let stage: Stage = "fetch";
  try {
    // 2. Pozyskanie treści (fetch z ochroną SSRF albo tekst wklejony przez użytkownika).
    // Zawężenie unii (narrowing) na zmiennej lokalnej, bo TS nie przenosi go przez osobny boolean.
    const input = parsed.data;
    const url = "url" in input ? input.url : null;
    const ad = "url" in input
      ? await fetchJob(input.url)
      : { source: "pasted" as const, title: input.title ?? "", text: input.text, companyUrl: null };

    // 3. Cache: kluczem jest TREŚĆ, nie URL. Ten sam URL z nową treścią = nowa analiza,
    //    ta sama treść pod innym URL-em (np. repost) = trafienie w cache.
    // Model ("dostawca:model") jest częścią klucza: zmiana dostawcy nie zwróci starej analizy.
    stage = "config";
    const model = analysisModelId();
    const key = cacheKey(model, ad.text);
    stage = "db-read";
    const hit = await findByCacheKey(key);
    if (hit) {
      // Trafienie w cache: wynik LLM jest wspólny, ale na listę trafia dopiero po dopisaniu własności.
      stage = "db-write";
      await linkAnalysisToUser(user.id, hit.id);
      return NextResponse.json({ slug: hit.slug, cached: true });
    }

    stage = "db-write";
    // 4. Zadanie w tle. Przy podwójnym kliknięciu startJob zwraca trwające zadanie (created=false)
    //    i drugiego wywołania LLM nie odpalamy.
    const job = await startJob(user.id, key);
    if (job.created) {
      // after(): kod wykona się PO wysłaniu odpowiedzi, ale w tej samej instancji funkcji.
      // Closure trzyma treść ogłoszenia w pamięci, więc nie musimy jej zapisywać w bazie.
      after(() => {
        let jobStage: Stage = "llm";
        return runJob(
          job.id,
          async () => {
            const analysis = await analyzeJob(ad.title, ad.text);
            jobStage = "db-write";
            const saved = await saveAnalysis({
              slug: makeSlug(analysis.title, key),
              cacheKey: key,
              sourceUrl: url,
              normalizedUrl: url ? normalizeUrl(url) : null,
              extractionSource: ad.source,
              model,
              companyUrl: ad.companyUrl,
              data: analysis,
            });
            await linkAnalysisToUser(user.id, saved.id);
            return saved.slug;
          },
          (err) => toPublicError(err, jobStage),
        );
      });
    }
    // 202 Accepted: żądanie przyjęte, wynik będzie później (klient odpytuje /api/analyze/jobs/[id]).
    return NextResponse.json({ jobId: job.id }, { status: 202 });
  } catch (err) {
    if (err instanceof FetchJobError) return NextResponse.json({ error: err.message, fallback: "paste" }, { status: 422 });
    const pub = toPublicError(err, stage);
    // Jedna linia z prefiksem: łatwo ją znaleźć w Vercel → Logs (szukaj "[analyze]").
    console.error(`[analyze] stage=${stage} code=${pub.code} msg=${pub.error}`, err);
    return NextResponse.json({ error: pub.error, code: pub.code }, { status: pub.status });
  }
}
