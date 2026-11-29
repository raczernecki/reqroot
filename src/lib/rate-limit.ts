import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Sliding window: płynniejszy niż fixed window (brak "podwójnego" limitu na granicy okna),
// tańszy obliczeniowo niż dokładny log żądań.
const LIMIT = Number(process.env.RATE_LIMIT_PER_HOUR ?? 10);

let limiter: Ratelimit | null | undefined;

function getLimiter(): Ratelimit | null {
  if (limiter !== undefined) return limiter;
  // Integracja Upstash w Vercel Marketplace ustawia KV_REST_API_*, a konsola Upstash daje UPSTASH_REDIS_REST_*.
  // Akceptujemy oba zestawy nazw.
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    limiter = null;
    return limiter;
  }
  limiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(LIMIT, "1 h"),
    prefix: "reqroot:analyze",
    analytics: false,
  });
  return limiter;
}

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number; reason: string };

export async function checkRateLimit(identifier: string): Promise<RateLimitResult> {
  const l = getLimiter();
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
