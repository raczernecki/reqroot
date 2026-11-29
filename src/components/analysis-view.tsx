import type { Analysis, DeepDive } from "@/lib/schema";
import { DeepDivePanel } from "./deep-dive-panel";

const PRIORITY = { high: "wysoki", medium: "średni", low: "niski" } as const;

// Server Component: cała treść renderuje się na serwerze. Interaktywny jest tylko przycisk "Rozwiń".
// <details> daje zwijanie odpowiedzi bez JS: najpierw spróbuj odpowiedzieć sam, potem podejrzyj.
export function AnalysisView({
  a,
  slug,
  companyUrl,
  deepDives,
}: {
  a: Analysis;
  slug: string;
  companyUrl: string | null;
  deepDives: Map<number, DeepDive>;
}) {
  return (
    <article className="space-y-8">
      <header>
        <h2 className="text-2xl font-semibold">{a.title}</h2>
        <p className="opacity-70">
          {a.company ?? ""}
          {isSafeUrl(companyUrl) && <> · <a href={companyUrl!} className="underline" target="_blank" rel="noopener noreferrer nofollow">strona firmy</a></>}
          {" · "}{a.seniority}
        </p>
        <p className="mt-2">{a.positionSummary}</p>
      </header>

      {(a.companyInfo.aboutFromAd || a.companyInfo.questionsToAsk.length > 0) && (
        <section>
          <h3 className="text-xl font-semibold">O firmie</h3>
          {a.companyInfo.aboutFromAd && <p>{a.companyInfo.aboutFromAd}</p>}
          {a.companyInfo.questionsToAsk.length > 0 && (
            <>
              <p className="mt-2 font-medium">Pytania, które możesz zadać firmie:</p>
              <ul className="list-disc pl-5">{a.companyInfo.questionsToAsk.map((q) => <li key={q}>{q}</li>)}</ul>
            </>
          )}
        </section>
      )}

      <section>
        <h3 className="text-xl font-semibold">Widełki {a.salary.source === "estimate" && <span className="text-sm text-amber-600">(szacunek AI, pewność: {a.salary.confidence})</span>}</h3>
        <ul>{a.salary.contracts.map((c) => <li key={c.type}>{c.type}: {c.min}–{c.max} {a.salary.currency}/{a.salary.period}</li>)}</ul>
        <p className="text-sm opacity-70">{a.salary.note}</p>
      </section>

      {a.redFlagsAndNotes.length > 0 && (
        <section>
          <h3 className="text-xl font-semibold">Na co zwrócić uwagę</h3>
          <ul className="list-disc pl-5">{a.redFlagsAndNotes.map((n) => <li key={n}>{n}</li>)}</ul>
        </section>
      )}

      <section>
        <h3 className="text-xl font-semibold">Wymagania</h3>
        <ul className="list-disc pl-5 space-y-1">
          {a.requirements.map((r) => (
            <li key={r.item}>
              <b>{r.item}</b>{r.mustHave ? "" : " (mile widziane)"}: {r.explanation}
              {r.howToProve && <div className="text-sm opacity-70">Jak to pokazać: {r.howToProve}</div>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="text-xl font-semibold">Obowiązki</h3>
        <ul className="list-disc pl-5">{a.responsibilities.map((r) => <li key={r.item}><b>{r.item}</b>: {r.explanation}</li>)}</ul>
      </section>

      <section>
        <h3 className="text-xl font-semibold">Technologie</h3>
        {a.technologies.map((t) => (
          <div key={t.name} className="mb-3">
            <b>{t.name}</b>: {t.description}
            {t.expectedLevel && <div className="text-sm">Oczekiwany poziom: {t.expectedLevel}</div>}
            <div className="text-sm opacity-70">Tematy na rozmowę: {t.likelyInterviewTopics.join(", ")}</div>
          </div>
        ))}
      </section>

      <section>
        <h3 className="text-xl font-semibold">Plan nauki</h3>
        {a.studyPlan.map((s, i) => (
          <div key={s.topic} className="mb-4 rounded border p-3">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <b>{s.topic}</b>
              <span className="text-sm opacity-70">priorytet: {PRIORITY[s.priority]}{s.estimatedHours > 0 && ` · ok. ${s.estimatedHours} h`}</span>
            </div>
            <p>{s.why}</p>
            <ul className="list-disc pl-5">{s.tasks.map((t) => <li key={t}>{t}</li>)}</ul>
            {isSafeUrl(s.officialDocsUrl) && <a className="text-sm underline" href={s.officialDocsUrl!} target="_blank" rel="noopener noreferrer">Dokumentacja</a>}
            <DeepDivePanel slug={slug} topicIndex={i} initial={deepDives.get(i) ?? null} />
          </div>
        ))}
      </section>

      <section>
        <h3 className="text-xl font-semibold">Pytania, których możesz się spodziewać</h3>
        <ol className="list-decimal pl-5 space-y-2">
          {a.interviewQuestions.map((q) => (
            <li key={q.question}>
              {q.question}
              {q.whatTheyCheck && <div className="text-sm opacity-70">Co sprawdzają: {q.whatTheyCheck}</div>}
              {q.sampleAnswer && (
                <details className="text-sm">
                  <summary className="cursor-pointer underline">Pokaż przykładową odpowiedź</summary>
                  <p className="whitespace-pre-wrap mt-1">{q.sampleAnswer}</p>
                </details>
              )}
            </li>
          ))}
        </ol>
      </section>
    </article>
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
