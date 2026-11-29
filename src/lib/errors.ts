import Anthropic from "@anthropic-ai/sdk";
import { LLMOutputError } from "./llm/types";

/** Brak/niepoprawna konfiguracja (zmienne środowiskowe). Nazwy zmiennych nie są sekretem. */
export class ConfigError extends Error {}

export type Stage = "fetch" | "config" | "db-read" | "search" | "llm" | "db-write";

export type PublicError = { code: string; error: string; status: number };

/**
 * Tłumaczy wyjątek na bezpieczny komunikat dla UI. Bez stack trace'ów, treści odpowiedzi
 * dostawcy i connection stringów. Szczegóły idą tylko do logów serwera.
 */
export function toPublicError(err: unknown, stage: Stage): PublicError {
  if (err instanceof ConfigError) {
    return { status: 500, code: "config", error: `Błąd konfiguracji serwera: ${err.message}` };
  }
  if (err instanceof Anthropic.APIError) {
    const s = err.status;
    if (s === 401 || s === 403) return { status: 502, code: "llm_auth", error: "Dostawca AI odrzucił klucz API (sprawdź DEEPSEEK_API_KEY / ANTHROPIC_API_KEY)." };
    if (s === 402) return { status: 502, code: "llm_billing", error: "Brak środków na koncie dostawcy AI." };
    if (s === 429) return { status: 503, code: "llm_rate_limit", error: "Dostawca AI chwilowo ogranicza zapytania. Spróbuj za minutę." };
    if (s === 400 || s === 422) {
      // Powód 400 to zwykle opis niepoprawnego parametru, bez sekretów, więc pokazujemy go (skrócony).
      return { status: 502, code: "llm_bad_request", error: `Dostawca AI odrzucił zapytanie (HTTP ${s}): ${providerMessage(err)}` };
    }
    return { status: 502, code: "llm_unavailable", error: `Dostawca AI niedostępny (HTTP ${s ?? "?"}).` };
  }
  if (err instanceof LLMOutputError) {
    return { status: 502, code: "llm_output", error: `Model zwrócił niepoprawną analizę: ${err.message}` };
  }
  if (stage === "db-read" || stage === "db-write") {
    // Drizzle owija błąd Postgresa ("Failed query: …"), właściwa przyczyna siedzi w `cause`.
    const msg = err instanceof Error ? `${err.message} ${(err.cause as Error | undefined)?.message ?? ""}` : "";
    if (/relation .* does not exist/i.test(msg)) {
      return { status: 500, code: "db_schema", error: "Brak tabel w bazie: migracja się nie wykonała (sprawdź log buildu produkcji: [migrate])." };
    }
    return { status: 500, code: "db", error: "Błąd bazy danych." };
  }
  return { status: 500, code: `unknown_${stage}`, error: "Analiza nie powiodła się." };
}

/** Komunikat z body błędu dostawcy, oczyszczony z czegoś, co wygląda na klucz, i skrócony. */
export function providerMessage(err: InstanceType<typeof Anthropic.APIError>): string {
  const body = err.error as { error?: { message?: string }; message?: string } | undefined;
  const raw = body?.error?.message ?? body?.message ?? err.message ?? "";
  return raw.replace(/(sk-|key[=:]\s*)[A-Za-z0-9_-]{8,}/gi, "$1***").slice(0, 300);
}
