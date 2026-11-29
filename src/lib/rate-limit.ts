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
  // Wgranie CV: parsowanie PDF kosztuje CPU, a nikt nie wgrywa CV 20 razy na godzinę.
  cv: { limit: 20, prefix: "reqroot:cv" },
} as const;
type Bucket = keyof typeof BUCKETS;

const limiters = new Map<Bucket, Ratelimit | null>();

let _redis: Redis | null | undefined;
function redisFromEnv(): Redis | null {
  if (_redis !== undefined) return _redis;
  // Integracja Upstash w Vercel Marketplace ustawia KV_REST_API_*, a konsola Upstash daje UPSTASH_REDIS_REST_*.
  // Akceptujemy oba zestawy nazw.
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  _redis = url && token ? new Redis({ url, token }) : null;
  return _redis;
}

function getLimiter(bucket: Bucket): Ratelimit | null {
  if (limiters.has(bucket)) return limiters.get(bucket)!;
  const redis = redisFromEnv();
  if (!redis) {
    limiters.set(bucket, null);
    return null;
  }
  const { limit, prefix } = BUCKETS[bucket];
  const l = new Ratelimit({
    redis,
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

/**
 * Magazyn limitów dla Better Auth (logowanie, rejestracja, reset hasła) w tym samym Upstashu.
 * Domyślny magazyn Better Auth to pamięć procesu, a na Vercelu każda funkcja ma własną pamięć,
 * więc atakujący zgadujący hasła trafiałby w coraz to nowy, pusty licznik.
 * Better Auth wymaga atomowego `consume` (sprawdź + zwiększ w jednym kroku): Ratelimit.limit() to zapewnia
 * (skrypt Lua po stronie Redisa), więc N równoległych prób nie przejdzie "na raz".
 * Zwraca undefined bez Upstasha: wtedy Better Auth wraca do pamięci (wystarczy lokalnie).
 */
export function authRateLimitStorage() {
  const redis = redisFromEnv();
  if (!redis) return undefined;
  // Jeden limiter na parę (okno, max): reguły różnią się per endpoint.
  const byRule = new Map<string, Ratelimit>();
  return {
    async consume(key: string, rule: { window: number; max: number }) {
      const id = `${rule.window}:${rule.max}`;
      let l = byRule.get(id);
      if (!l) {
        l = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(rule.max, `${rule.window} s`), prefix: "reqroot:auth", analytics: false });
        byRule.set(id, l);
      }
      const { success, reset } = await l.limit(key);
      return { allowed: success, retryAfter: success ? null : Math.max(1, Math.ceil((reset - Date.now()) / 1000)) };
    },
  };
}
