import { describe, expect, it } from "vitest";
import { cacheKey, makeSlug, normalizeUrl } from "./cache-key";

describe("normalizeUrl", () => {
  it("usuwa parametry śledzące, fragment, www i końcowy slash", () => {
    expect(normalizeUrl("https://WWW.JustJoin.it/job/abc/?utm_source=x&b=2&a=1#apply")).toBe("https://justjoin.it/job/abc?a=1&b=2");
  });
});

describe("cacheKey", () => {
  it("ignoruje różnice w białych znakach", () => {
    expect(cacheKey("m", "React  i\n TypeScript")).toBe(cacheKey("m", "React i TypeScript"));
  });
  it("zależy od modelu", () => {
    expect(cacheKey("a", "x")).not.toBe(cacheKey("b", "x"));
  });
});

describe("makeSlug", () => {
  it("transliteruje polskie znaki", () => {
    expect(makeSlug("Główny Inżynier Łódź", "abcdef1234")).toBe("glowny-inzynier-lodz-abcdef12");
  });
  it("ma fallback dla pustego tytułu", () => {
    expect(makeSlug("!!!", "abcdef1234")).toBe("ogloszenie-abcdef12");
  });
});
