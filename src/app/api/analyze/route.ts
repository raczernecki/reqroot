import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchJob, FetchJobError } from "@/lib/fetch-job";
import { analyzeJob, analysisModelId } from "@/lib/analyze";
import { cacheKey, makeSlug, normalizeUrl } from "@/lib/cache-key";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { findByCacheKey, saveAnalysis } from "@/lib/analysis-repo";
import { toPublicError, type Stage } from "@/lib/errors";

export const maxDuration = 120; // generowanie trwa dziesiątki sekund

const Body = z.union([
  z.object({ url: z.url() }),
  z.object({ text: z.string().min(200).max(50_000), title: z.string().max(300).optional() }),
]);

export async function POST(req: Request) {
  // 1. Rate limit PRZED jakąkolwiek pracą: walidacja, fetch i model kosztują.
  const rl = await checkRateLimit(clientIp(req));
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
    const job = "url" in input
      ? await fetchJob(input.url)
      : { source: "pasted" as const, title: input.title ?? "", text: input.text, companyUrl: null };

    // 3. Cache: kluczem jest TREŚĆ, nie URL. Ten sam URL z nową treścią = nowa analiza,
    //    ta sama treść pod innym URL-em (np. repost) = trafienie w cache.
    // Model ("dostawca:model") jest częścią klucza: zmiana dostawcy nie zwróci starej analizy.
    stage = "config";
    const model = analysisModelId();
    const key = cacheKey(model, job.text);
    stage = "db-read";
    const hit = await findByCacheKey(key);
    if (hit) return NextResponse.json({ slug: hit.slug, cached: true });

    // 4. Model + zapis.
    stage = "llm";
    const analysis = await analyzeJob(job.title, job.text);
    stage = "db-write";
    const slug = await saveAnalysis({
      slug: makeSlug(analysis.title, key),
      cacheKey: key,
      sourceUrl: url,
      normalizedUrl: url ? normalizeUrl(url) : null,
      extractionSource: job.source,
      model,
      companyUrl: job.companyUrl,
      data: analysis,
    });
    return NextResponse.json({ slug, cached: false });
  } catch (err) {
    if (err instanceof FetchJobError) return NextResponse.json({ error: err.message, fallback: "paste" }, { status: 422 });
    const pub = toPublicError(err, stage);
    // Jedna linia z prefiksem: łatwo ją znaleźć w Vercel → Logs (szukaj "[analyze]").
    console.error(`[analyze] stage=${stage} code=${pub.code} msg=${pub.error}`, err);
    return NextResponse.json({ error: pub.error, code: pub.code }, { status: pub.status });
  }
}
