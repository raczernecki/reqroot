import { describe, expect, it } from "vitest";
import { resolveSources } from "./company-research";
import type { CompanyResearchDraft } from "./schema";

const sources = [
  { url: "https://a.example/", title: "A" },
  { url: "https://b.example/", title: "B" },
  { url: "https://c.example/", title: "C" },
];

const draft = (facts: CompanyResearchDraft["facts"]): CompanyResearchDraft => ({
  identifiedCompany: "Acme",
  confidence: "high",
  summary: "s",
  facts,
  interviewAngles: [],
  caveats: [],
});

describe("resolveSources", () => {
  it("odrzuca numery spoza listy i fakty bez poprawnego źródła", () => {
    const r = resolveSources(
      draft([
        { category: "profile", text: "ok", sources: [3, 3, 99] },
        { category: "news", text: "zmyślone", sources: [0, 7] },
      ]),
      sources,
    );
    expect(r.facts).toEqual([{ category: "profile", text: "ok", sources: [1] }]);
    expect(r.sources).toEqual([{ url: "https://c.example/", title: "C" }]);
  });

  it("przenumerowuje źródła do faktycznie użytych, w kolejności pierwszego użycia", () => {
    const r = resolveSources(
      draft([
        { category: "tech", text: "x", sources: [2] },
        { category: "culture", text: "y", sources: [1, 2] },
      ]),
      sources,
    );
    expect(r.facts.map((f) => f.sources)).toEqual([[1], [2, 1]]);
    expect(r.sources.map((s) => s.title)).toEqual(["B", "A"]);
  });
});
