import { describe, expect, it, vi } from "vitest";
import { AnthropicWebSearchResearcher, parseResearch, safeHttpsUrl } from "./anthropic-web-search";

// Kształt odpowiedzi jak w dokumentacji DeepSeek Web Tools (server_tool_use + web_search_tool_result + text z citations).
const content = [
  { type: "server_tool_use", id: "srvtoolu_1", name: "deepseek_web_search", input: { action: "search", queries: ["Acme"] } },
  {
    type: "web_search_tool_result",
    tool_use_id: "srvtoolu_1",
    content: [
      { type: "web_search_result", title: "Acme — O nas", url: "https://acme.example/o-nas#top", page_age: null, snippet: "Acme robi rakiety" },
      { type: "web_search_result", title: "Zły link", url: "javascript:alert(1)" },
      { type: "web_search_result", title: "HTTP", url: "http://acme.example/" },
    ],
  },
  {
    type: "text",
    text: "Acme produkuje rakiety.",
    citations: [
      { type: "web_search_result_location", url: "https://acme.example/o-nas", title: "dup", cited_text: "x" },
      { type: "web_search_result_location", url: "https://news.example/acme", title: null, cited_text: "runda B" },
    ],
  },
];

describe("parseResearch", () => {
  it("zbiera unikalne źródła https z wyników i cytowań", () => {
    const r = parseResearch(content, { server_tool_use: { web_search_requests: 1 } });
    expect(r.text).toBe("Acme produkuje rakiety.");
    expect(r.searches).toBe(1);
    expect(r.sources.map((s) => s.url)).toEqual(["https://acme.example/o-nas", "https://news.example/acme"]);
    expect(r.sources[1].title).toBe("news.example"); // brak tytułu → host
  });

  it("ignoruje błąd wyszukiwania i pustą treść", () => {
    const r = parseResearch([{ type: "web_search_tool_result", content: [{ type: "web_search_tool_result_error", error_code: "unavailable" }] }]);
    expect(r).toEqual({ text: "", sources: [], searches: 0 });
  });
});

describe("safeHttpsUrl", () => {
  it("odrzuca nie-https i dane logowania", () => {
    expect(safeHttpsUrl("https://user:pw@x.example/")).toBeNull();
    expect(safeHttpsUrl("data:text/html,x")).toBeNull();
    expect(safeHttpsUrl("nie-url")).toBeNull();
  });
});

describe("AnthropicWebSearchResearcher", () => {
  it("deklaruje narzędzie serwerowe z tool_choice auto i bez thinking", async () => {
    const create = vi.fn().mockResolvedValue({ stop_reason: "end_turn", content, usage: {} });
    const searchTool = { type: "deepseek_web_search", name: "deepseek_web_search" };
    const r = new AnthropicWebSearchResearcher({ provider: "deepseek", model: "deepseek-flash", maxTokens: 100, client: { create } as never, searchTool });
    await r.research({ system: "s", user: "u" });
    const req = create.mock.calls[0][0];
    expect(req.tools).toEqual([searchTool]);
    expect(req.tool_choice).toEqual({ type: "auto" });
    expect(req.thinking).toEqual({ type: "disabled" });
  });

  it("ucięta odpowiedź to błąd, a nie połowa researchu", async () => {
    const create = vi.fn().mockResolvedValue({ stop_reason: "max_tokens", content: [], usage: {} });
    const r = new AnthropicWebSearchResearcher({ provider: "d", model: "m", maxTokens: 1, client: { create } as never, searchTool: {} });
    await expect(r.research({ system: "s", user: "u" })).rejects.toThrow(/max_tokens/);
  });
});
