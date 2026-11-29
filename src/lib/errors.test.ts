import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { ConfigError, toPublicError } from "./errors";
import { LLMOutputError } from "./llm/types";

describe("toPublicError", () => {
  it("konfiguracja", () => {
    expect(toPublicError(new ConfigError("brak zmiennej DEEPSEEK_API_KEY"), "config")).toMatchObject({ code: "config" });
  });
  it("brak tabeli (błąd owinięty przez Drizzle)", () => {
    const err = new Error("Failed query: select …", { cause: new Error('relation "analyses" does not exist') });
    expect(toPublicError(err, "db-read").code).toBe("db_schema");
  });
  it("klucz API odrzucony", () => {
    const err = Anthropic.APIError.generate(401, { error: { message: "bad key" } }, "bad key", new Headers());
    expect(toPublicError(err, "llm").code).toBe("llm_auth");
  });
  it("400 pokazuje powód od dostawcy i maskuje klucze", () => {
    const err = Anthropic.APIError.generate(400, { error: { message: "tool_choice not supported in thinking mode, key=sk-abcdefghijkl" } }, "x", new Headers());
    const pub = toPublicError(err, "llm");
    expect(pub.error).toContain("thinking mode");
    expect(pub.error).not.toContain("abcdefghijkl");
  });
  it("brak środków", () => {
    const err = Anthropic.APIError.generate(402, { error: { message: "Insufficient Balance" } }, "x", new Headers());
    expect(toPublicError(err, "llm").code).toBe("llm_billing");
  });
  it("niepoprawny wynik modelu", () => {
    expect(toPublicError(new LLMOutputError("x"), "llm").code).toBe("llm_output");
  });
  it("nie ujawnia szczegółów nieznanych błędów", () => {
    const pub = toPublicError(new Error("postgres://user:secret@host"), "db-write");
    expect(pub.error).not.toContain("secret");
  });
});
