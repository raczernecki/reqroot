import { createHash } from "node:crypto";

// Podbij, gdy zmienisz prompt lub schemat: stare wpisy przestaną trafiać w cache
// (zamiast serwować wyniki wygenerowane starą wersją).
export const PROMPT_VERSION = "v3"; // v3: bogatsza analiza (odpowiedzi, firma, priorytety)

const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|ref$|refid$|trk$|trackingId$)/i;

/** Ten sam link z innym utm_* czy #fragmentem ma dać ten sam klucz. */
export function normalizeUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = "";
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
  for (const key of [...u.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) u.searchParams.delete(key);
  }
  u.searchParams.sort();
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, "");
  return u.toString();
}

/** Białe znaki różnią się między pobraniami tej samej strony; nie powinny zmieniać klucza. */
export function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function cacheKey(model: string, text: string): string {
  return createHash("sha256").update(`${PROMPT_VERSION}\n${model}\n${normalizeText(text)}`).digest("hex");
}

/** "Senior React Developer @ ACME" -> "senior-react-developer-acme-3f9a1c2b" */
export function makeSlug(title: string, key: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/ł/g, "l").replace(/Ł/g, "L")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `${base || "ogloszenie"}-${key.slice(0, 8)}`;
}
