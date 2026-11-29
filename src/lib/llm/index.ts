import Anthropic from "@anthropic-ai/sdk";
import { AnthropicCompatibleLLM } from "./anthropic-compatible";
import type { StructuredLLM } from "./types";
import { ConfigError } from "../errors";

export type { StructuredLLM } from "./types";
export { LLMOutputError } from "./types";

/**
 * Fabryka wybierająca strategię po zmiennej LLM_PROVIDER (wzorzec Strategy + Factory).
 * Klucze czytamy tylko tutaj, po stronie serwera. Ten moduł nie może trafić do klienta.
 */
const PROVIDERS = {
  deepseek: () => {
    const apiKey = required("DEEPSEEK_API_KEY");
    return new AnthropicCompatibleLLM({
      provider: "deepseek",
      model: process.env.LLM_MODEL ?? "deepseek-flash",
      maxTokens: Number(process.env.LLM_MAX_TOKENS ?? 16384),
      client: new Anthropic({ apiKey, baseURL: "https://api.deepseek.com/anthropic" }).messages,
    });
  },
  anthropic: () => {
    const apiKey = required("ANTHROPIC_API_KEY");
    return new AnthropicCompatibleLLM({
      provider: "anthropic",
      model: process.env.LLM_MODEL ?? "claude-sonnet-5-5",
      maxTokens: Number(process.env.LLM_MAX_TOKENS ?? 16000),
      client: new Anthropic({ apiKey }).messages,
    });
  },
} satisfies Record<string, () => StructuredLLM>;

export type ProviderName = keyof typeof PROVIDERS;

let cached: StructuredLLM | null = null;

export function getLLM(): StructuredLLM {
  if (cached) return cached;
  const name = (process.env.LLM_PROVIDER ?? "deepseek") as ProviderName;
  const factory = PROVIDERS[name];
  if (!factory) throw new ConfigError(`Nieznany LLM_PROVIDER: ${name}. Dostępne: ${Object.keys(PROVIDERS).join(", ")}`);
  cached = factory();
  return cached;
}

function required(key: string): string {
  const v = process.env[key];
  if (!v) throw new ConfigError(`brak zmiennej ${key}`);
  return v;
}
