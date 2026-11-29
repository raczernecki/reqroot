/**
 * Port wyszukiwania w sieci. Reszta aplikacji nie wie, kto szuka (DeepSeek, Anthropic,
 * w przyszłości np. Brave/Tavily). Ważne: źródła pochodzą z wyników wyszukiwarki,
 * a nie z tekstu modelu, więc nie mogą być zmyślonym URL-em.
 */
export interface WebResearcher {
  /** "dostawca:model", zapisywany w bazie obok wyniku. */
  readonly id: string;
  research(req: ResearchRequest): Promise<ResearchResult>;
}

export type ResearchRequest = { system: string; user: string };

export type WebSource = { url: string; title: string; snippet?: string; pageAge?: string | null };

export type ResearchResult = {
  /** Odpowiedź modelu po wyszukiwaniu (notatki, nieustrukturyzowane). */
  text: string;
  /** Unikalne źródła (https) z wyników wyszukiwania i cytowań, w kolejności pojawienia się. */
  sources: WebSource[];
  /** Ile wyszukiwań faktycznie wykonano (z usage.server_tool_use), do logów. */
  searches: number;
};
