import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AnthropicCompatibleLLM, type MessagesClient } from "./anthropic-compatible";
import { LLMOutputError } from "./types";

const schema = z.object({ title: z.string(), level: z.enum(["junior", "senior"]) });
const req = { system: "s", user: "u", schema, toolName: "save", toolDescription: "d" };

function toolResponse(input: unknown, stop_reason = "tool_use") {
  return { stop_reason, content: [{ type: "tool_use", id: "t1", name: "save", input }] };
}

function llmWith(...responses: unknown[]) {
  const create = vi.fn();
  for (const r of responses) create.mockResolvedValueOnce(r);
  const llm = new AnthropicCompatibleLLM({ provider: "test", model: "m", maxTokens: 100, client: { create } as unknown as MessagesClient });
  return { llm, create };
}

describe("AnthropicCompatibleLLM", () => {
  it("wymusza narzędzie i zwraca zwalidowany wynik", async () => {
    const { llm, create } = llmWith(toolResponse({ title: "Dev", level: "senior" }));
    await expect(llm.generate(req)).resolves.toEqual({ title: "Dev", level: "senior" });
    const args = create.mock.calls[0][0];
    expect(args.tool_choice).toEqual({ type: "tool", name: "save" });
    expect(args.thinking).toEqual({ type: "disabled" });
    expect(args.tools[0].input_schema.type).toBe("object");
    expect(args.tools[0].input_schema.$schema).toBeUndefined();
    expect(llm.id).toBe("test:m");
  });

  it("naprawia błędny wynik jedną dodatkową próbą z listą błędów", async () => {
    const { llm, create } = llmWith(toolResponse({ title: "Dev", level: "guru" }), toolResponse({ title: "Dev", level: "junior" }));
    await expect(llm.generate(req)).resolves.toEqual({ title: "Dev", level: "junior" });
    expect(create).toHaveBeenCalledTimes(2);
    const retryMsgs = create.mock.calls[1][0].messages;
    expect(retryMsgs).toHaveLength(3);
    expect(retryMsgs[2].content[0]).toMatchObject({ type: "tool_result", tool_use_id: "t1" });
  });

  it("poddaje się po dwóch błędnych próbach", async () => {
    const bad = toolResponse({ title: 1 });
    const { llm } = llmWith(bad, bad);
    await expect(llm.generate(req)).rejects.toBeInstanceOf(LLMOutputError);
  });

  it("zgłasza ucięcie na max_tokens zamiast walidować połowę JSON-a", async () => {
    const { llm } = llmWith(toolResponse({}, "max_tokens"));
    await expect(llm.generate(req)).rejects.toThrow(/max_tokens/);
  });
});
