"use client";

import { useState } from "react";
import type { Analysis } from "@/lib/schema";

// Wersja MVP: wynik renderujemy od razu na stronie.
// Następny krok: zapis do Postgresa i osobna podstrona /analiza/[slug].
export default function Home() {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Analysis | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    const body = showPaste && text ? { text } : { url };
    const res = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error);
      if (data.fallback === "paste") setShowPaste(true);
      return;
    }
    setResult(data.analysis);
  }

  return (
    <main className="mx-auto max-w-3xl p-6 space-y-6">
      <h1 className="text-3xl font-bold">Reqroot</h1>
      <form onSubmit={submit} className="space-y-3">
        <input className="w-full rounded border p-2" type="url" placeholder="https://… link do ogłoszenia" value={url} onChange={(e) => setUrl(e.target.value)} required={!showPaste} />
        <button type="button" className="text-sm underline" onClick={() => setShowPaste((v) => !v)}>
          {showPaste ? "Użyj linku" : "Strona blokuje pobieranie? Wklej treść"}
        </button>
        {showPaste && <textarea className="h-48 w-full rounded border p-2" value={text} onChange={(e) => setText(e.target.value)} placeholder="Treść ogłoszenia" />}
        <button disabled={loading} className="rounded bg-black px-4 py-2 text-white disabled:opacity-50">
          {loading ? "Analizuję… (do minuty)" : "Analizuj"}
        </button>
      </form>
      {error && <p className="text-red-600">{error}</p>}
      {result && <AnalysisView a={result} />}
    </main>
  );
}

function AnalysisView({ a }: { a: Analysis }) {
  return (
    <article className="space-y-6">
      <header>
        <h2 className="text-2xl font-semibold">{a.title}</h2>
        <p className="opacity-70">{a.company ?? ""} · {a.seniority}</p>
        <p className="mt-2">{a.positionSummary}</p>
      </header>
      <section>
        <h3 className="text-xl font-semibold">Widełki {a.salary.source === "estimate" && <span className="text-sm text-amber-600">(szacunek AI, pewność: {a.salary.confidence})</span>}</h3>
        <ul>{a.salary.contracts.map((c) => <li key={c.type}>{c.type}: {c.min}–{c.max} {a.salary.currency}/{a.salary.period}</li>)}</ul>
        <p className="text-sm opacity-70">{a.salary.note}</p>
      </section>
      <section>
        <h3 className="text-xl font-semibold">Wymagania</h3>
        <ul className="list-disc pl-5">{a.requirements.map((r) => <li key={r.item}><b>{r.item}</b>{r.mustHave ? "" : " (mile widziane)"}: {r.explanation}</li>)}</ul>
      </section>
      <section>
        <h3 className="text-xl font-semibold">Obowiązki</h3>
        <ul className="list-disc pl-5">{a.responsibilities.map((r) => <li key={r.item}><b>{r.item}</b>: {r.explanation}</li>)}</ul>
      </section>
      <section>
        <h3 className="text-xl font-semibold">Technologie</h3>
        {a.technologies.map((t) => (
          <div key={t.name} className="mb-3"><b>{t.name}</b>: {t.description}<div className="text-sm opacity-70">Tematy na rozmowę: {t.likelyInterviewTopics.join(", ")}</div></div>
        ))}
      </section>
      <section>
        <h3 className="text-xl font-semibold">Plan nauki</h3>
        {a.studyPlan.map((s) => (
          <div key={s.topic} className="mb-3">
            <b>{s.topic}</b>: {s.why}
            <ul className="list-disc pl-5">{s.tasks.map((t) => <li key={t}>{t}</li>)}</ul>
            {isSafeUrl(s.officialDocsUrl) && <a className="text-sm underline" href={s.officialDocsUrl!} target="_blank" rel="noopener noreferrer">Dokumentacja</a>}
          </div>
        ))}
      </section>
      <section>
        <h3 className="text-xl font-semibold">Pytania, których możesz się spodziewać</h3>
        <ol className="list-decimal pl-5">{a.interviewQuestions.map((q) => <li key={q}>{q}</li>)}</ol>
      </section>
    </article>
  );
}

// URL pochodzi z modelu, więc to niezaufane dane: bez tej kontroli
// "javascript:..." w href byłby wektorem XSS.
function isSafeUrl(u: string | null): boolean {
  if (!u) return false;
  try {
    return new URL(u).protocol === "https:";
  } catch {
    return false;
  }
}
