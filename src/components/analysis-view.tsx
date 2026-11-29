import type { Analysis, CompanyResearch, DeepDive } from "@/lib/schema";
import { CompanyResearchPanel } from "./company-research-panel";
import { DeepDivePanel } from "./deep-dive-panel";
import { Markdown } from "./markdown";

const PRIORITY = {
  high: { label: "priorytet wysoki", cls: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200" },
  medium: { label: "priorytet średni", cls: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" },
  low: { label: "priorytet niski", cls: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
} as const;

type Section = { id: string; label: string };

function Badge({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`inline-block px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

// Server Component: cała treść renderuje się na serwerze. Interaktywny jest tylko przycisk "Rozwiń".
// <details> daje zwijanie odpowiedzi bez JS: najpierw spróbuj odpowiedzieć sam, potem podejrzyj.
export function AnalysisView({
  a,
  slug,
  companyUrl,
  deepDives,
  research,
}: {
  a: Analysis;
  slug: string;
  companyUrl: string | null;
  deepDives: Map<number, DeepDive>;
  research: { data: CompanyResearch; createdAt: Date } | null;
}) {
  const sections: Section[] = [
    { id: "firma", label: "O firmie" },
    { id: "widelki", label: "Widełki" },
    ...(a.redFlagsAndNotes.length ? [{ id: "uwagi", label: "Na co uważać" }] : []),
    { id: "wymagania", label: "Wymagania" },
    { id: "obowiazki", label: "Obowiązki" },
    { id: "technologie", label: "Technologie" },
    { id: "plan", label: "Plan nauki" },
    { id: "pytania", label: "Pytania" },
  ];
  // Link do treningu jest też w nagłówku; tu tylko spis sekcji tej strony.
  const totalHours = a.studyPlan.reduce((sum, s) => sum + (s.estimatedHours || 0), 0);

  return (
    <div className="lg:grid lg:grid-cols-[190px_1fr] lg:gap-8">
      {/* Spis treści: na desktopie przyklejony z boku, na telefonie poziomy pasek na górze. */}
      <nav aria-label="Spis treści" className="sticky top-14 z-10 -mx-6 mb-4 overflow-x-auto border-b bg-background/95 px-6 py-2 backdrop-blur lg:top-20 lg:mx-0 lg:mb-0 lg:h-fit lg:border-b-0 lg:p-0">
        <ul className="flex gap-4 whitespace-nowrap text-sm lg:flex-col lg:gap-2">
          {sections.map((sec) => (
            <li key={sec.id}><a href={`#${sec.id}`} className="opacity-70 hover:opacity-100 hover:underline">{sec.label}</a></li>
          ))}
        </ul>
      </nav>
    <article className="min-w-0 space-y-8">
      <header>
        <h2 className="text-3xl font-light tracking-tight">{a.title}</h2>
        <p className="opacity-70">
          {a.company ?? ""}
          {isSafeUrl(companyUrl) && <> · <a href={companyUrl!} className="underline" target="_blank" rel="noopener noreferrer nofollow">strona firmy</a></>}
          {" · "}{a.seniority}
        </p>
        <Markdown className="mt-2">{a.positionSummary}</Markdown>
        <a href={`/analiza/${slug}/trening`} className="mt-3 inline-block bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary-hover">
          Trening: quiz z oceną AI i fiszki →
        </a>
      </header>

      <section id="firma" className="scroll-mt-28">
        <h3 className="text-xl font-semibold">O firmie</h3>
        {a.companyInfo.aboutFromAd && <Markdown>{a.companyInfo.aboutFromAd}</Markdown>}
        {a.companyInfo.questionsToAsk.length > 0 && (
          <>
            <p className="mt-2 font-medium">Pytania, które możesz zadać firmie:</p>
            <ul className="list-disc pl-5">{a.companyInfo.questionsToAsk.map((q) => <li key={q}>{q}</li>)}</ul>
          </>
        )}
        {a.company && <CompanyResearchPanel slug={slug} initial={research ? { research: research.data, researchedAt: new Date(research.createdAt).toISOString() } : null} />}
      </section>

      <section id="widelki" className="scroll-mt-28">
        <h3 className="text-xl font-semibold">Widełki {a.salary.source === "estimate" && <span className="text-sm text-amber-600">(szacunek AI, pewność: {a.salary.confidence})</span>}</h3>
        <ul>{a.salary.contracts.map((c) => <li key={c.type}>{c.type}: {c.min}–{c.max} {a.salary.currency}/{a.salary.period}</li>)}</ul>
        <p className="text-sm opacity-70">{a.salary.note}</p>
      </section>

      {a.redFlagsAndNotes.length > 0 && (
        <section id="uwagi" className="scroll-mt-28 border-l-4 border-amber-500 pl-4">
          <h3 className="text-xl font-semibold">Na co zwrócić uwagę</h3>
          <ul className="list-disc pl-5">{a.redFlagsAndNotes.map((n) => <li key={n}>{n}</li>)}</ul>
        </section>
      )}

      <section id="wymagania" className="scroll-mt-28">
        <h3 className="text-xl font-semibold">Wymagania</h3>
        <ul className="list-disc pl-5 space-y-1">
          {a.requirements.map((r) => (
            <li key={r.item}>
              <b>{r.item}</b> {r.mustHave ? <Badge className="bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200">wymagane</Badge> : <Badge className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">mile widziane</Badge>}
              <div>{r.explanation}</div>
              {r.howToProve && <div className="text-sm opacity-70">Jak to pokazać: {r.howToProve}</div>}
            </li>
          ))}
        </ul>
      </section>

      <section id="obowiazki" className="scroll-mt-28">
        <h3 className="text-xl font-semibold">Obowiązki</h3>
        <ul className="list-disc pl-5">{a.responsibilities.map((r) => <li key={r.item}><b>{r.item}</b>: {r.explanation}</li>)}</ul>
      </section>

      <section id="technologie" className="scroll-mt-28">
        <h3 className="text-xl font-semibold">Technologie</h3>
        {a.technologies.map((t) => (
          <div key={t.name} className="mb-3">
            <b>{t.name}</b>: {t.description}
            {t.expectedLevel && <div className="text-sm">Oczekiwany poziom: {t.expectedLevel}</div>}
            <div className="text-sm opacity-70">Tematy na rozmowę: {t.likelyInterviewTopics.join(", ")}</div>
          </div>
        ))}
      </section>

      <section id="plan" className="scroll-mt-28">
        <h3 className="text-xl font-semibold">Plan nauki {totalHours > 0 && <span className="text-sm font-normal opacity-70">· łącznie ok. {totalHours} h</span>}</h3>
        {a.studyPlan.map((s, i) => (
          <div key={s.topic} className="mb-4 border p-3">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <b>{s.topic}</b>
              <Badge className={PRIORITY[s.priority].cls}>{PRIORITY[s.priority].label}</Badge>
              {s.estimatedHours > 0 && <span className="text-sm opacity-70">ok. {s.estimatedHours} h</span>}
            </div>
            <Markdown className="mt-1">{s.why}</Markdown>
            <ul className="list-disc pl-5">{s.tasks.map((t) => <li key={t}>{t}</li>)}</ul>
            {isSafeUrl(s.officialDocsUrl) && <a className="text-sm underline" href={s.officialDocsUrl!} target="_blank" rel="noopener noreferrer">Dokumentacja</a>}
            <DeepDivePanel slug={slug} topicIndex={i} initial={deepDives.get(i) ?? null} />
          </div>
        ))}
      </section>

      <section id="pytania" className="scroll-mt-28">
        <h3 className="text-xl font-semibold">Pytania, których możesz się spodziewać</h3>
        <ol className="list-decimal pl-5 space-y-2">
          {a.interviewQuestions.map((q) => (
            <li key={q.question}>
              {q.question}
              {q.whatTheyCheck && <div className="text-sm opacity-70">Co sprawdzają: {q.whatTheyCheck}</div>}
              {q.sampleAnswer && (
                <details className="text-sm">
                  <summary className="cursor-pointer underline">Pokaż przykładową odpowiedź</summary>
                  <Markdown className="mt-1 bg-muted p-3">{q.sampleAnswer}</Markdown>
                </details>
              )}
            </li>
          ))}
        </ol>
      </section>
    </article>
    </div>
  );
}

// URL może pochodzić z modelu lub z obcej strony, więc to niezaufane dane: bez tej kontroli
// "javascript:..." w href byłby wektorem XSS.
export function isSafeUrl(u: string | null | undefined): boolean {
  if (!u) return false;
  try {
    const p = new URL(u).protocol;
    return p === "https:" || p === "http:";
  } catch {
    return false;
  }
}
