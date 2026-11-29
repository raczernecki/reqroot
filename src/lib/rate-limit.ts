import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Sliding window: płynniejszy niż fixed window (brak "podwójnego" limitu na granicy okna),
// tańszy obliczeniowo niż dokładny log żądań.
const LIMIT = Number(process.env.RATE_LIMIT_PER_HOUR ?? 10);

const BUCKETS = {
  analyze: { limit: LIMIT, prefix: "reqroot:analyze" },
  // Pogłębienia klika się częściej (kilka tematów na analizę), więc limit jest wyższy.
  "deep-dive": { limit: Number(process.env.DEEP_DIVE_LIMIT_PER_HOUR ?? 30), prefix: "reqroot:deep-dive" },
  "question-bank": { limit: Number(process.env.QUESTION_BANK_LIMIT_PER_HOUR ?? 10), prefix: "reqroot:question-bank" },
  // Ocena to małe wywołanie, a w trakcie treningu klika się je często.
  // Research to dwa wywołania modelu, a klika się go raz na analizę.
  "company-research": { limit: Number(process.env.COMPANY_RESEARCH_LIMIT_PER_HOUR ?? 10), prefix: "reqroot:company-research" },
  grade: { limit: Number(process.env.GRADE_LIMIT_PER_HOUR ?? 120), prefix: "reqroot:grade" },
} as const;
type Bucket = keyof typeof BUCKETS;

const limiters = new Map<Bucket, Ratelimit | null>();

function getLimiter(bucket: Bucket): Ratelimit | null {
  if (limiters.has(bucket)) return limiters.get(bucket)!;
  // Integracja Upstash w Vercel Marketplace ustawia KV_REST_API_*, a konsola Upstash daje UPSTASH_REDIS_REST_*.
  // Akceptujemy oba zestawy nazw.
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    limiters.set(bucket, null);
    return null;
  }
  const { limit, prefix } = BUCKETS[bucket];
  const l = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(limit, "1 h"),
    prefix,
    analytics: false,
  });
  limiters.set(bucket, l);
  return l;
}

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number; reason: string };

export async function checkRateLimit(identifier: string, bucket: Bucket = "analyze"): Promise<RateLimitResult> {
  const l = getLimiter(bucket);
  if (!l) {
    // Fail closed na produkcji: brak limitera = brak ochrony portfela.
    if (process.env.NODE_ENV === "production") {
      return { ok: false, retryAfterSec: 60, reason: "Rate limiter nie jest skonfigurowany (brak UPSTASH_REDIS_REST_URL/TOKEN lub KV_REST_API_URL/TOKEN)" };
    }
    return { ok: true };
  }
  const { success, reset } = await l.limit(identifier);
  if (success) return { ok: true };
  return { ok: false, retryAfterSec: Math.max(1, Math.ceil((reset - Date.now()) / 1000)), reason: "Limit analiz na godzinę wyczerpany" };
}

/**
 * Na Vercelu x-forwarded-for ustawia platforma (pierwszy adres = klient).
 * Gotcha: poza zaufanym proxy ten nagłówek może podać każdy, więc nie ufaj mu na własnym serwerze.
 */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
