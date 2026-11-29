import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";

const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 10_000;

export class FetchJobError extends Error {}

// --- Ochrona przed SSRF -------------------------------------------------
// Bez tego ktoś może podać http://169.254.169.254/ (metadane chmury) albo
// http://localhost:… i nasz serwer grzecznie pobierze mu wewnętrzne dane.
function isPrivateAddress(ip: string): boolean {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchJobError("Niepoprawny URL");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new FetchJobError("Dozwolone tylko http(s)");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host)
    ? [host]
    : (await lookup(host, { all: true }).catch(() => {
        throw new FetchJobError("Nie znaleziono domeny");
      })).map((r) => r.address);
  if (addrs.length === 0 || addrs.some(isPrivateAddress)) throw new FetchJobError("Adres niedozwolony");
  // Gotcha: DNS rebinding (inna odpowiedź DNS przy właściwym fetchu) nadal
  // jest teoretycznie możliwy. Na serverless Vercela ryzyko jest niskie,
  // pełna ochrona wymaga przypięcia IP w agencie HTTP.
  return url;
}

// Redirecty obsługujemy ręcznie, żeby każdy kolejny adres też przeszedł walidację.
async function safeFetch(raw: string, hops = 3): Promise<string> {
  const url = await assertPublicUrl(raw);
  let res: Response;
  try {
    res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "ReqrootBot/0.1 (+job-ad analyzer)", accept: "text/html" },
    });
  } catch (err) {
    // Timeout, reset połączenia, błąd TLS: to też "nie da się pobrać", a nie błąd serwera.
    console.warn("[fetch-job]", url.hostname, err);
    throw new FetchJobError("Nie udało się połączyć ze stroną ogłoszenia, wklej treść ręcznie");
  }
  if (res.status >= 300 && res.status < 400) {
    const next = res.headers.get("location");
    if (!next || hops === 0) throw new FetchJobError("Zbyt wiele przekierowań");
    return safeFetch(new URL(next, url).toString(), hops - 1);
  }
  if (!res.ok) throw new FetchJobError(`Strona zwróciła ${res.status}, wklej treść ręcznie`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new FetchJobError("Strona jest za duża");
  return new TextDecoder().decode(buf);
}

// --- Ekstrakcja treści --------------------------------------------------
type JobPosting = { title?: string; description?: string; [k: string]: unknown };

function findJobPosting(node: unknown): JobPosting | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findJobPosting(n);
      if (hit) return hit;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  const type = obj["@type"];
  if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) return obj as JobPosting;
  return findJobPosting(obj["@graph"]);
}

export type ExtractedJob = {
  source: "json-ld" | "readability";
  title: string;
  text: string;
  /** Strona firmy z danych strukturalnych ogłoszenia, nie od modelu (model zgaduje domeny). */
  companyUrl: string | null;
};

function companyUrlFrom(job: JobPosting): string | null {
  const org = job.hiringOrganization as { sameAs?: unknown; url?: unknown } | undefined;
  for (const c of [org?.sameAs, org?.url].flat()) {
    if (typeof c !== "string") continue;
    try {
      const u = new URL(c);
      if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
    } catch {
      /* pomijamy */
    }
  }
  return null;
}

export function extractJob(html: string): ExtractedJob {
  const { document } = parseHTML(html);

  // 1) schema.org/JobPosting: najczystsze dane, które portale publikują dla Google Jobs.
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const job = findJobPosting(JSON.parse(s.textContent ?? ""));
      if (job?.description) {
        // Gotcha: w linkedom document.textContent dla fragmentu to null,
        // więc parsujemy pełny dokument i czytamy body.
        const { document: d } = parseHTML(`<!doctype html><html><body>${job.description}</body></html>`);
        const extra = JSON.stringify({ ...job, description: undefined }, null, 1);
        return {
          source: "json-ld",
          title: job.title ?? "",
          text: `${d.body.textContent ?? ""}\n\nMetadane:\n${extra}`,
          companyUrl: companyUrlFrom(job),
        };
      }
    } catch {
      /* uszkodzony JSON-LD, próbujemy dalej */
    }
  }

  // 2) Fallback: Readability ("tryb czytania").
  const article = new Readability(document as unknown as Document).parse();
  if (!article?.textContent || article.textContent.trim().length < 200) {
    throw new FetchJobError("Nie udało się wyciągnąć treści ogłoszenia, wklej ją ręcznie");
  }
  return { source: "readability", title: article.title ?? "", text: article.textContent, companyUrl: null };
}

export async function fetchJob(url: string): Promise<ExtractedJob> {
  return extractJob(await safeFetch(url));
}
