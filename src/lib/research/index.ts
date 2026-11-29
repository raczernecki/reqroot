import Anthropic from "@anthropic-ai/sdk";
import { ConfigError } from "../errors";
import { AnthropicWebSearchResearcher } from "./anthropic-web-search";
import type { WebResearcher } from "./types";

export type { WebResearcher, WebSource, ResearchResult } from "./types";

/**
 * Fabryka, jak getLLM(). Dostawcę wyszukiwania można ustawić osobno (RESEARCH_PROVIDER),
 * bo jakość wyszukiwarki i koszt to inna oś niż jakość modelu do analizy.
 */
const PROVIDERS = {
  deepseek: () =>
    new AnthropicWebSearchResearcher({
      provider: "deepseek",
      // Dokumentacja Web Tools zaleca deepseek-flash; wyszukiwania nie są płatne, płacimy za tokeny.
      model: process.env.RESEARCH_MODEL ?? "deepseek-flash",
      maxTokens: 8192,
      client: new Anthropic({ apiKey: required("DEEPSEEK_API_KEY"), baseURL: "https://api.deepseek.com/anthropic" }).messages,
      searchTool: { type: "deepseek_web_search", name: "deepseek_web_search" },
    }),
  anthropic: () =>
    new AnthropicWebSearchResearcher({
      provider: "anthropic",
      model: process.env.RESEARCH_MODEL ?? "claude-sonnet-5-5",
      maxTokens: 8192,
      client: new Anthropic({ apiKey: required("ANTHROPIC_API_KEY") }).messages,
      // max_uses: twardy limit wyszukiwań na żądanie (u Anthropic są płatne per wyszukiwanie).
      searchTool: { type: "web_search_20250305", name: "web_search", max_uses: 5 },
    }),
} satisfies Record<string, () => WebResearcher>;

let cached: WebResearcher | null = null;

export function getResearcher(): WebResearcher {
  if (cached) return cached;
  const name = (process.env.RESEARCH_PROVIDER ?? process.env.LLM_PROVIDER ?? "deepseek") as keyof typeof PROVIDERS;
  const factory = PROVIDERS[name];
  if (!factory) throw new ConfigError(`Nieznany RESEARCH_PROVIDER: ${name}. Dostępne: ${Object.keys(PROVIDERS).join(", ")}`);
  cached = factory();
  return cached;
}

function required(key: string): string {
  const v = process.env[key];
  if (!v) throw new ConfigError(`brak zmiennej ${key}`);
  return v;
}
