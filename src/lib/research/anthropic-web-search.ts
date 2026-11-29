import type Anthropic from "@anthropic-ai/sdk";
import type { MessagesClient } from "../llm/anthropic-compatible";
import { LLMOutputError } from "../llm/types";
import type { ResearchRequest, ResearchResult, WebResearcher, WebSource } from "./types";

type Options = {
  provider: string;
  model: string;
  maxTokens: number;
  client: MessagesClient;
  /**
   * Deklaracja narzędzia serwerowego. Kształt różni się między dostawcami:
   * DeepSeek: { type: "deepseek_web_search", name: "deepseek_web_search" }
   * Anthropic: { type: "web_search_20250305", name: "web_search", max_uses: 5 }
   */
  searchTool: Record<string, unknown>;
};

/**
 * Adapter wyszukiwania dla API zgodnych z Anthropic Messages.
 *
 * Narzędzie serwerowe (server tool) wykonuje DOSTAWCA w trakcie jednego żądania:
 * model szuka, czyta wyniki i pisze odpowiedź; my nie odsyłamy żadnego tool_result.
 *
 * Gotchas (DeepSeek, dokumentacja Web Tools):
 * - narzędzia serwerowego nie da się wymusić przez tool_choice (400), więc zostaje "auto";
 * - nie można go łączyć z innymi narzędziami, więc strukturyzację robimy w OSOBNYM wywołaniu.
 */
export class AnthropicWebSearchResearcher implements WebResearcher {
  readonly id: string;
  constructor(private readonly opts: Options) {
    this.id = `${opts.provider}:${opts.model}`;
  }

  async research(req: ResearchRequest): Promise<ResearchResult> {
    const res = await this.opts.client.create({
      model: this.opts.model,
      max_tokens: this.opts.maxTokens,
      system: req.system,
      messages: [{ role: "user", content: req.user }],
      // SDK zna tylko typy narzędzi Anthropic; deklaracja DeepSeeka jest dla niego "obca".
      tools: [this.opts.searchTool as unknown as Anthropic.ToolUnion],
      tool_choice: { type: "auto" },
      // Bez thinking: zwykłe wyszukiwanie z cytowaniami (szybciej i taniej niż "deep search").
      thinking: { type: "disabled" },
    });
    if (res.stop_reason === "max_tokens") {
      throw new LLMOutputError(`Wynik wyszukiwania ucięty na limicie max_tokens (${this.opts.maxTokens})`);
    }
    return parseResearch(res.content as unknown[], res.usage as unknown);
  }
}

/** Czysta funkcja: łatwa do testu na nagranych odpowiedziach, bez sieci. */
export function parseResearch(content: unknown[], usage?: unknown): ResearchResult {
  const sources = new Map<string, WebSource>();
  const add = (s: WebSource) => {
    const url = safeHttpsUrl(s.url);
    if (!url || sources.has(url)) return;
    sources.set(url, { ...s, url, title: s.title || new URL(url).hostname });
  };
  const texts: string[] = [];

  for (const raw of content) {
    const b = raw as Record<string, unknown>;
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const r of b.content as Record<string, unknown>[]) {
        if (r.type !== "web_search_result") continue; // np. web_search_tool_result_error
        add({ url: String(r.url ?? ""), title: String(r.title ?? ""), snippet: str(r.snippet), pageAge: str(r.page_age) ?? null });
      }
    } else if (b.type === "text" && typeof b.text === "string") {
      texts.push(b.text);
      for (const c of (b.citations as Record<string, unknown>[] | null | undefined) ?? []) {
        if (c.type === "web_search_result_location") add({ url: String(c.url ?? ""), title: String(c.title ?? ""), snippet: str(c.cited_text) });
      }
    }
  }

  const u = (usage as { server_tool_use?: { web_search_requests?: number } } | undefined)?.server_tool_use;
  return { text: texts.join("").trim(), sources: [...sources.values()], searches: u?.web_search_requests ?? 0 };
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v ? v : undefined;
}

/** Tylko https i bez danych logowania w URL-u: te linki trafią do href w UI. */
export function safeHttpsUrl(u: string): string | null {
  try {
    const url = new URL(u);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}
