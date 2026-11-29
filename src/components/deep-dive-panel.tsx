"use client";

import { useState } from "react";
import type { DeepDive } from "@/lib/schema";

const DIFFICULTY = { easy: "łatwe", medium: "średnie", hard: "trudne" } as const;

export function DeepDivePanel({ slug, topicIndex, initial }: { slug: string; topicIndex: number; initial: DeepDive | null }) {
  const [data, setData] = useState<DeepDive | null>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function expand() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/analiza/${slug}/deep-dive`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topicIndex }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.code ? `${json.error} [${json.code}]` : json.error);
      else setData(json.deepDive);
    } catch {
      setError("Błąd sieci, spróbuj ponownie");
    } finally {
      setLoading(false);
    }
  }

  if (!data) {
    return (
      <div className="mt-2">
        <button onClick={expand} disabled={loading} className="rounded bg-black px-3 py-1 text-sm text-white disabled:opacity-50">
          {loading ? "Generuję materiał… (1–3 min)" : "Rozwiń: wiedza, pytania, ćwiczenia, materiały"}
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  return (
    <details className="mt-3" open={!initial}>
      <summary className="cursor-pointer font-medium underline">Materiał do nauki</summary>
      <div className="mt-2 space-y-5 text-sm">
        <p className="whitespace-pre-wrap">{data.overview}</p>

        <div>
          <h4 className="font-semibold">Kluczowe pojęcia</h4>
          {data.keyConcepts.map((c) => (
            <div key={c.name} className="mt-2">
              <b>{c.name}</b>: <span className="whitespace-pre-wrap">{c.explanation}</span>
              {c.example && <pre className="mt-1 overflow-x-auto rounded bg-black/5 p-2">{c.example}</pre>}
            </div>
          ))}
        </div>

        <div>
          <h4 className="font-semibold">Pytania z odpowiedziami</h4>
          {data.interviewQuestions.map((q) => (
            <details key={q.question} className="mt-2">
              <summary className="cursor-pointer">{q.question}</summary>
              <div className="mt-1 space-y-1 pl-3">
                <p className="whitespace-pre-wrap">{q.sampleAnswer}</p>
                {q.followUps.length > 0 && <p><i>Możliwe dopytania:</i> {q.followUps.join(" · ")}</p>}
                {q.commonMistakes.length > 0 && <p><i>Typowe błędy:</i> {q.commonMistakes.join(" · ")}</p>}
              </div>
            </details>
          ))}
        </div>

        <div>
          <h4 className="font-semibold">Ćwiczenia</h4>
          {data.exercises.map((e) => (
            <div key={e.title} className="mt-2 rounded border p-2">
              <b>{e.title}</b> <span className="opacity-70">({DIFFICULTY[e.difficulty]})</span>
              <p className="whitespace-pre-wrap">{e.task}</p>
              {e.hints.length > 0 && (
                <details><summary className="cursor-pointer">Podpowiedzi</summary><ul className="list-disc pl-5">{e.hints.map((h) => <li key={h}>{h}</li>)}</ul></details>
              )}
              <details><summary className="cursor-pointer">Rozwiązanie</summary><pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-black/5 p-2">{e.solution}</pre></details>
            </div>
          ))}
        </div>

        {data.resources.length > 0 && (
          <div>
            <h4 className="font-semibold">Materiały (zweryfikowane linki)</h4>
            <ul className="list-disc pl-5">
              {data.resources.map((r) => (
                <li key={r.url}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="underline">{r.title}</a> <span className="opacity-70">({r.type})</span>: {r.why}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h4 className="font-semibold">Sprawdź się</h4>
          <ul className="list-disc pl-5">{data.selfCheck.map((s) => <li key={s}>☐ {s}</li>)}</ul>
        </div>
      </div>
    </details>
  );
}
