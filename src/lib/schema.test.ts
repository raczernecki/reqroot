import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AnalysisSchema, DeepDiveSchema, GradeSchema, QuestionBankSchema, upcastAnalysis } from "./schema";

const v1 = {
  title: "Senior Dev",
  company: "ACME",
  seniority: "senior",
  positionSummary: "x",
  responsibilities: [{ item: "a", explanation: "b" }],
  requirements: [{ item: "React", mustHave: true, explanation: "e" }],
  technologies: [{ name: "React", description: "d", likelyInterviewTopics: ["hooks"] }],
  salary: { source: "ad", currency: "PLN", period: "hour", contracts: [{ type: "B2B", min: 1, max: 2 }], confidence: "high", note: "" },
  studyPlan: [{ topic: "React", why: "w", tasks: ["t"], officialDocsUrl: null }],
  interviewQuestions: ["Co to jest hook?"],
};

describe("upcastAnalysis", () => {
  it("podnosi analizę z v1 (pytania jako stringi) do bieżącego schematu", () => {
    const a = upcastAnalysis(v1);
    expect(AnalysisSchema.safeParse(a).success).toBe(true);
    expect(a.interviewQuestions[0]).toEqual({ question: "Co to jest hook?", whatTheyCheck: "", sampleAnswer: "" });
    expect(a.studyPlan[0].priority).toBe("medium");
  });
});

describe("schematy jako input_schema narzędzi", () => {
  it.each([["analysis", AnalysisSchema], ["deep dive", DeepDiveSchema], ["question bank", QuestionBankSchema], ["grade", GradeSchema]])("%s eksportuje się do JSON Schema typu object", (_, schema) => {
    const json = z.toJSONSchema(schema) as { type: string; required: string[] };
    expect(json.type).toBe("object");
    expect(json.required.length).toBeGreaterThan(1);
  });
});

describe("GradeSchema", () => {
  it("odrzuca ocenę spoza skali (model nie może dać 11/10)", () => {
    const g = { score: 11, verdict: "strong", coveredPoints: [], missingPoints: [], mistakes: [], improvedAnswer: "", tip: "" };
    expect(GradeSchema.safeParse(g).success).toBe(false);
  });
});
