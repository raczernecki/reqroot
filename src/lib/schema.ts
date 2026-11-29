import { z } from "zod";

// Jeden schemat = jedno źródło prawdy: używamy go do wymuszenia formatu
// odpowiedzi modelu (structured outputs) ORAZ do typów w UI.
export const AnalysisSchema = z.object({
  title: z.string(),
  company: z.string().nullable(),
  seniority: z.enum(["intern", "junior", "mid", "senior", "lead", "unknown"]),
  positionSummary: z.string().describe("Opis stanowiska w 3-5 zdaniach"),
  responsibilities: z.array(
    z.object({ item: z.string(), explanation: z.string() }),
  ),
  requirements: z.array(
    z.object({
      item: z.string(),
      mustHave: z.boolean(),
      explanation: z.string(),
    }),
  ),
  technologies: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      likelyInterviewTopics: z.array(z.string()),
    }),
  ),
  salary: z.object({
    // "ad" = z treści ogłoszenia, "estimate" = szacunek modelu.
    // Rozróżnienie jest kluczowe dla uczciwości wobec użytkownika.
    source: z.enum(["ad", "estimate"]),
    currency: z.string(),
    period: z.enum(["month", "hour", "year"]),
    contracts: z.array(
      z.object({ type: z.string(), min: z.number(), max: z.number() }),
    ),
    confidence: z.enum(["low", "medium", "high"]),
    note: z.string(),
  }),
  studyPlan: z.array(
    z.object({
      topic: z.string(),
      why: z.string(),
      tasks: z.array(z.string()),
      // TODO: linki z modelu bywają zmyślone; po wdrożeniu web_search
      // zastąp je URL-ami ze źródeł i weryfikuj HEAD-em przed zapisem.
      officialDocsUrl: z.string().nullable(),
    }),
  ),
  interviewQuestions: z.array(z.string()),
});

export type Analysis = z.infer<typeof AnalysisSchema>;
