import { assertPublicUrl } from "./fetch-job";

/**
 * Linki od modelu bywają zmyślone (poprawnie wyglądający URL, który nie istnieje).
 * Dwa filtry:
 * 1. allowlista domen: tylko źródła, którym ufamy merytorycznie;
 * 2. sprawdzenie, że strona istnieje (HEAD, a przy 403/405 GET, bo część serwerów nie obsługuje HEAD).
 * Gotcha: to potwierdza ISTNIENIE strony, nie to, że treść pasuje do tematu.
 */
const ALLOWED_HOSTS = [
  "developer.mozilla.org", "web.dev", "roadmap.sh", "github.com", "martinfowler.com", "refactoring.guru",
  "nodejs.org", "docs.nestjs.com", "expressjs.com", "react.dev", "nextjs.org", "vercel.com",
  "typescriptlang.org", "postgresql.org", "mongodb.com", "redis.io", "docker.com", "kubernetes.io",
  "python.org", "djangoproject.com", "fastapi.tiangolo.com", "spring.io", "learn.microsoft.com",
  "go.dev", "rust-lang.org", "kotlinlang.org", "angular.dev", "vuejs.org", "svelte.dev",
  "aws.amazon.com", "cloud.google.com", "graphql.org", "owasp.org", "testing-library.com",
  "jestjs.io", "vitest.dev", "playwright.dev", "git-scm.com", "freecodecamp.org", "youtube.com",
];

export function isAllowedHost(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    // Subdomeny dozwolonych domen (np. docs.docker.com) i oficjalne docs.* są OK.
    return ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) || host.startsWith("docs.");
  } catch {
    return false;
  }
}

async function exists(url: string): Promise<boolean> {
  try {
    await assertPublicUrl(url); // nawet z allowlisty: obrona w głąb (defense in depth) przed SSRF
    const opts = { redirect: "follow" as const, signal: AbortSignal.timeout(5000), headers: { "user-agent": "ReqrootBot/0.1 (+link-check)" } };
    let res = await fetch(url, { ...opts, method: "HEAD" });
    if (res.status === 403 || res.status === 405) res = await fetch(url, { ...opts, method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

/** Zostawia tylko linki z allowlisty, które odpowiadają 2xx. Sprawdzenia idą równolegle. */
export async function verifyLinks<T extends { url: string }>(items: T[]): Promise<T[]> {
  const candidates = items.filter((i) => isAllowedHost(i.url));
  const ok = await Promise.all(candidates.map((i) => exists(i.url)));
  return candidates.filter((_, idx) => ok[idx]);
}
