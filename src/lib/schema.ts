import { z } from "zod";

// Jeden schemat = jedno źródło prawdy: format odpowiedzi modelu (tool input_schema),
// walidacja (Zod) i typy w UI/DB.

const SalarySchema = z.object({
  // "ad" = z treści ogłoszenia, "estimate" = szacunek modelu. Kluczowe dla uczciwości.
  source: z.enum(["ad", "estimate"]),
  currency: z.string(),
  period: z.enum(["month", "hour", "year"]),
  contracts: z.array(z.object({ type: z.string(), min: z.number(), max: z.number() })),
  confidence: z.enum(["low", "medium", "high"]),
  note: z.string(),
});

export const AnalysisSchema = z.object({
  title: z.string(),
  company: z.string().nullable(),
  companyInfo: z
    .object({
      aboutFromAd: z.string().describe("Co wiemy o firmie WYŁĄCZNIE z treści ogłoszenia: branża, produkt, wielkość, kultura"),
      questionsToAsk: z.array(z.string()).describe("3-5 sensownych pytań, które kandydat może zadać firmie"),
    })
    .describe("Informacje o firmie; bez zgadywania faktów spoza ogłoszenia"),
  seniority: z.enum(["intern", "junior", "mid", "senior", "lead", "unknown"]),
  positionSummary: z.string().describe("Opis stanowiska w 4-6 zdaniach"),
  responsibilities: z.array(z.object({ item: z.string(), explanation: z.string() })),
  requirements: z.array(
    z.object({
      item: z.string(),
      mustHave: z.boolean(),
      explanation: z.string(),
      howToProve: z.string().describe("Jak na rozmowie/w CV pokazać, że spełniasz to wymaganie"),
    }),
  ),
  technologies: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      expectedLevel: z.string().describe("Jakiego poziomu znajomości realnie oczekuje to stanowisko"),
      likelyInterviewTopics: z.array(z.string()),
    }),
  ),
  salary: SalarySchema,
  studyPlan: z.array(
    z.object({
      topic: z.string(),
      why: z.string(),
      priority: z.enum(["high", "medium", "low"]),
      estimatedHours: z.number().describe("Szacowany czas nauki w godzinach"),
      tasks: z.array(z.string()),
      officialDocsUrl: z.string().nullable(),
    }),
  ),
  interviewQuestions: z.array(
    z.object({
      question: z.string(),
      whatTheyCheck: z.string().describe("Co rekruter sprawdza tym pytaniem"),
      sampleAnswer: z.string().describe("Wzorcowa odpowiedź w 4-8 zdaniach, konkretna, z przykładem"),
    }),
  ),
  redFlagsAndNotes: z.array(z.string()).describe("Rzeczy wymagające doprecyzowania lub uwagi (np. 100% onsite, niejasne widełki)"),
});

export type Analysis = z.infer<typeof AnalysisSchema>;

/**
 * "Migracja przy odczycie" (upcasting): analizy zapisane starszą wersją schematu (v1/v2)
 * mają w JSONB inny kształt. Zamiast migrować dane w bazie, podnosimy je do bieżącego
 * typu przy odczycie i uzupełniamy brakujące pola neutralnymi wartościami.
 */
export function upcastAnalysis(raw: unknown): Analysis {
  const parsed = AnalysisSchema.safeParse(raw);
  if (parsed.success) return parsed.data;

  const r = raw as Record<string, unknown> & Partial<Record<keyof Analysis, unknown>>;
  type Old = Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? (v as Old[]) : []);
  return {
    title: String(r.title ?? ""),
    company: (r.company as string | null) ?? null,
    companyInfo: { aboutFromAd: "", questionsToAsk: [] },
    seniority: (r.seniority as Analysis["seniority"]) ?? "unknown",
    positionSummary: String(r.positionSummary ?? ""),
    responsibilities: arr(r.responsibilities) as Analysis["responsibilities"],
    requirements: arr(r.requirements).map((q) => ({ howToProve: "", ...q })) as Analysis["requirements"],
    technologies: arr(r.technologies).map((t) => ({ expectedLevel: "", ...t })) as Analysis["technologies"],
    salary: r.salary as Analysis["salary"],
    studyPlan: arr(r.studyPlan).map((s) => ({ priority: "medium", estimatedHours: 0, ...s })) as Analysis["studyPlan"],
    interviewQuestions: arr(r.interviewQuestions).map((q) =>
      typeof q === "string" ? { question: q, whatTheyCheck: "", sampleAnswer: "" } : q,
    ) as Analysis["interviewQuestions"],
    redFlagsAndNotes: [],
  };
}

// --- Pogłębienie tematu ("Rozwiń") ---------------------------------------

export const DeepDiveSchema = z.object({
  overview: z.string().describe("Wyczerpujące wprowadzenie do tematu: 3-6 akapitów, od podstaw do poziomu wymaganego na stanowisku"),
  keyConcepts: z.array(
    z.object({
      name: z.string(),
      explanation: z.string(),
      example: z.string().nullable().describe("Krótki przykład kodu lub sytuacji; null jeśli zbędny"),
    }),
  ),
  interviewQuestions: z.array(
    z.object({
      question: z.string(),
      sampleAnswer: z.string().describe("Pełna wzorcowa odpowiedź, jak od mocnego kandydata na tym poziomie"),
      followUps: z.array(z.string()).describe("Pytania dodatkowe, które może zadać rekruter"),
      commonMistakes: z.array(z.string()),
    }),
  ),
  exercises: z.array(
    z.object({
      title: z.string(),
      difficulty: z.enum(["easy", "medium", "hard"]),
      task: z.string().describe("Treść zadania, wystarczająco konkretna, by dało się je wykonać"),
      hints: z.array(z.string()),
      solution: z.string().describe("Rozwiązanie z wyjaśnieniem; kod jeśli dotyczy"),
    }),
  ),
  resources: z.array(
    z.object({
      title: z.string(),
      url: z.string().describe("Tylko URL-e, których istnienia jesteś pewien; preferuj oficjalną dokumentację"),
      type: z.enum(["docs", "article", "course", "video", "book", "repo"]),
      why: z.string(),
    }),
  ),
  selfCheck: z.array(z.string()).describe("Lista 'umiem…' do samodzielnego sprawdzenia gotowości"),
});

export type DeepDive = z.infer<typeof DeepDiveSchema>;

// --- Bank pytań, fiszki i ocena odpowiedzi ---------------------------------

export const QUESTION_CATEGORIES = ["technical", "system-design", "coding", "behavioral", "company"] as const;

export const QuestionBankSchema = z.object({
  questions: z
    .array(
      z.object({
        category: z.enum(QUESTION_CATEGORIES),
        topic: z.string().describe("Technologia lub obszar, np. 'NestJS', 'PostgreSQL', 'Współpraca w zespole'"),
        difficulty: z.enum(["easy", "medium", "hard"]),
        question: z.string(),
        answer: z.string().describe("Wzorcowa odpowiedź w Markdown, na poziomie stanowiska; kod w blokach ```"),
        keyPoints: z.array(z.string()).describe("3-6 punktów, które MUSI zawierać dobra odpowiedź; używane jako kryteria oceny"),
      }),
    )
    .describe("25-35 pytań pokrywających wszystkie kluczowe wymagania ogłoszenia"),
  flashcards: z
    .array(z.object({ front: z.string(), back: z.string().describe("Zwięzła odpowiedź w Markdown, 1-4 zdania lub krótki kod") }))
    .describe("25-40 fiszek z pojęć, definicji, porównań i 'gotchas' z tego stosu technologicznego"),
});
export type QuestionBank = z.infer<typeof QuestionBankSchema>;

export const GradeSchema = z.object({
  score: z.number().min(0).max(10).describe("Ocena 0-10 względem poziomu stanowiska"),
  verdict: z.enum(["strong", "acceptable", "weak"]),
  coveredPoints: z.array(z.string()),
  missingPoints: z.array(z.string()),
  mistakes: z.array(z.string()).describe("Błędy merytoryczne lub nieprecyzyjności; pusta lista jeśli brak"),
  improvedAnswer: z.string().describe("Twoja odpowiedź poprawiona i uzupełniona, w Markdown, zachowując styl kandydata"),
  tip: z.string().describe("Jedna konkretna rada na rozmowę"),
});
export type Grade = z.infer<typeof GradeSchema>;

export const RESEARCH_CATEGORIES = ["profile", "product", "tech", "culture", "news", "reviews"] as const;

/** Wynik strukturyzacji (2. wywołanie). `sources` to NUMERY z listy źródeł z wyszukiwania, nie URL-e. */
export const CompanyResearchDraftSchema = z.object({
  identifiedCompany: z.string().describe("Pełna nazwa firmy, którą faktycznie znaleziono w źródłach"),
  confidence: z.enum(["high", "medium", "low"]).describe("Pewność, że źródła dotyczą TEJ firmy z ogłoszenia (a nie firmy o podobnej nazwie)"),
  summary: z.string().describe("3-5 zdań: kim jest firma, co robi, na jakim etapie jest. Markdown, bez numerów źródeł"),
  facts: z
    .array(
      z.object({
        category: z.enum(RESEARCH_CATEGORIES),
        text: z.string().describe("Jeden konkretny fakt, 1-2 zdania"),
        sources: z.array(z.number().int()).describe("Numery źródeł [n], które potwierdzają fakt; min. 1"),
      }),
    )
    .describe("8-15 faktów, każdy z co najmniej jednym źródłem"),
  interviewAngles: z.array(z.string()).describe("3-5 sposobów, jak wykorzystać tę wiedzę na rozmowie (o co zapytać, co podkreślić)"),
  caveats: z.array(z.string()).describe("Czego nie udało się ustalić lub co jest niepewne/sprzeczne; pusta lista jeśli brak"),
});
export type CompanyResearchDraft = z.infer<typeof CompanyResearchDraftSchema>;

/** To, co zapisujemy w bazie i pokazujemy: fakty z rozwiązanymi źródłami. */
export type CompanyResearch = Omit<CompanyResearchDraft, "facts"> & {
  facts: { category: (typeof RESEARCH_CATEGORIES)[number]; text: string; sources: number[] }[];
  sources: { url: string; title: string }[];
};
