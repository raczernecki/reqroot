"use client";

import { useMemo, useState } from "react";
import type { Grade, QuestionBank } from "@/lib/schema";
import { Markdown } from "./markdown";

type Props = {
  slug: string;
  initialBank: QuestionBank | null;
  initialScores: Record<string, number>;
  analysisQuestions: { question: string; answer: string }[];
};

type QuizItem = { ref: string; question: string; answer: string; category: string; difficulty?: string; topic?: string };

const CATEGORY: Record<string, string> = {
  technical: "techniczne", "system-design": "projektowanie", coding: "kod", behavioral: "behawioralne", company: "o firmie", analysis: "z analizy",
};

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.code ? `${json.error} [${json.code}]` : json.error);
  return json as T;
}

/** Fisher–Yates: jedyne poprawne tasowanie; sort(() => Math.random() - 0.5) daje nierówny rozkład. */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function TrainingClient({ slug, initialBank, initialScores, analysisQuestions }: Props) {
  const [bank, setBank] = useState(initialBank);
  const [mode, setMode] = useState<"quiz" | "flashcards">("quiz");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setLoading(true);
    setError(null);
    try {
      setBank((await postJson<{ bank: QuestionBank }>(`/api/analiza/${slug}/question-bank`, {})).bank);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const quizItems: QuizItem[] = useMemo(
    () => [
      ...analysisQuestions.map((q, i) => ({ ref: `analysis:${i}`, question: q.question, answer: q.answer, category: "analysis" })),
      ...(bank?.questions ?? []).map((q, i) => ({ ref: `bank:${i}`, question: q.question, answer: q.answer, category: q.category, difficulty: q.difficulty, topic: q.topic })),
    ],
    [analysisQuestions, bank],
  );

  return (
    <div className="space-y-4">
      {!bank && (
        <div className="rounded border p-4">
          <p>Masz {analysisQuestions.length} pytań z analizy. Wygeneruj pełny bank (ok. 30 pytań z kryteriami oceny i ok. 30 fiszek) dopasowany do ogłoszenia.</p>
          <button onClick={generate} disabled={loading} className="mt-2 rounded bg-black px-3 py-1.5 text-sm text-white disabled:opacity-50">
            {loading ? "Generuję bank pytań… (1–3 min)" : "Wygeneruj bank pytań i fiszki"}
          </button>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
        </div>
      )}

      <div className="flex gap-2" role="tablist">
        {(["quiz", "flashcards"] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`rounded px-3 py-1 text-sm ${mode === m ? "bg-black text-white" : "border"}`}
            disabled={m === "flashcards" && !bank}>
            {m === "quiz" ? `Quiz z oceną AI (${quizItems.length})` : `Fiszki (${bank?.flashcards.length ?? 0})`}
          </button>
        ))}
      </div>

      {mode === "quiz" ? <Quiz slug={slug} items={quizItems} initialScores={initialScores} /> : bank && <Flashcards cards={bank.flashcards} />}
    </div>
  );
}

function Quiz({ slug, items, initialScores }: { slug: string; items: QuizItem[]; initialScores: Record<string, number> }) {
  const [filter, setFilter] = useState<string>("all");
  const [order, setOrder] = useState<QuizItem[] | null>(null);
  const [pos, setPos] = useState(0);
  const [answer, setAnswer] = useState("");
  const [grade, setGrade] = useState<Grade | null>(null);
  const [showRef, setShowRef] = useState(false);
  const [scores, setScores] = useState(initialScores);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categories = useMemo(() => Array.from(new Set(items.map((i) => i.category))), [items]);
  const base = useMemo(() => items.filter((i) => filter === "all" || i.category === filter), [items, filter]);
  const list = order ?? base;
  const current = list[pos % Math.max(list.length, 1)];
  const answered = base.filter((i) => scores[i.ref] !== undefined);
  const avg = answered.length ? answered.reduce((s, i) => s + scores[i.ref], 0) / answered.length : null;

  function go(delta: number) {
    setPos((p) => (p + delta + list.length) % list.length);
    setAnswer("");
    setGrade(null);
    setShowRef(false);
    setError(null);
  }

  async function submit() {
    setLoading(true);
    setError(null);
    try {
      const { grade } = await postJson<{ grade: Grade }>(`/api/analiza/${slug}/grade`, { ref: current.ref, answer });
      setGrade(grade);
      setScores((s) => ({ ...s, [current.ref]: Math.round(grade.score) }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  if (!current) return <p>Brak pytań w tej kategorii.</p>;
  const verdictCls = { strong: "border-green-600", acceptable: "border-amber-500", weak: "border-red-600" } as const;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select value={filter} onChange={(e) => { setFilter(e.target.value); setOrder(null); setPos(0); }} className="rounded border px-2 py-1 bg-background">
          <option value="all">Wszystkie kategorie</option>
          {categories.map((c) => <option key={c} value={c}>{CATEGORY[c] ?? c}</option>)}
        </select>
        <button onClick={() => { setOrder(shuffle(base)); setPos(0); }} className="rounded border px-2 py-1">Losowa kolejność</button>
        <span className="opacity-70">
          Pytanie {(pos % list.length) + 1}/{list.length} · ocenione {answered.length}/{base.length}{avg !== null && ` · średnia ${avg.toFixed(1)}/10`}
        </span>
      </div>

      <div className="rounded border p-4 space-y-3">
        <div className="flex flex-wrap gap-2 text-xs opacity-70">
          <span>{CATEGORY[current.category] ?? current.category}</span>
          {current.topic && <span>· {current.topic}</span>}
          {current.difficulty && <span>· {current.difficulty}</span>}
          {scores[current.ref] !== undefined && <span>· ostatnio {scores[current.ref]}/10</span>}
        </div>
        <p className="text-lg font-medium">{current.question}</p>
        <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={7} maxLength={4000}
          placeholder="Odpowiedz tak, jak na rozmowie. Możesz wkleić kod."
          className="w-full rounded border p-2 font-mono text-sm bg-background" />
        <div className="flex flex-wrap gap-2">
          <button onClick={submit} disabled={loading || answer.trim().length < 10} className="rounded bg-black px-3 py-1.5 text-sm text-white disabled:opacity-50">
            {loading ? "Oceniam…" : "Oceń moją odpowiedź"}
          </button>
          <button onClick={() => setShowRef((v) => !v)} className="rounded border px-3 py-1.5 text-sm">{showRef ? "Ukryj" : "Pokaż"} wzorcową odpowiedź</button>
          <button onClick={() => go(-1)} className="rounded border px-3 py-1.5 text-sm">← Poprzednie</button>
          <button onClick={() => go(1)} className="rounded border px-3 py-1.5 text-sm">Następne →</button>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}

        {grade && (
          <div className={`space-y-2 rounded border-l-4 p-3 text-sm ${verdictCls[grade.verdict]}`}>
            <p className="text-base font-semibold">Ocena: {grade.score}/10</p>
            {grade.coveredPoints.length > 0 && <p>✅ <b>Masz:</b> {grade.coveredPoints.join(" · ")}</p>}
            {grade.missingPoints.length > 0 && <p>➕ <b>Zabrakło:</b> {grade.missingPoints.join(" · ")}</p>}
            {grade.mistakes.length > 0 && <p>⚠️ <b>Błędy:</b> {grade.mistakes.join(" · ")}</p>}
            <p>💡 {grade.tip}</p>
            <details><summary className="cursor-pointer underline">Twoja odpowiedź poprawiona</summary><Markdown className="mt-1">{grade.improvedAnswer}</Markdown></details>
          </div>
        )}
        {showRef && <Markdown className="rounded bg-black/5 p-3 dark:bg-white/5">{current.answer}</Markdown>}
      </div>
    </div>
  );
}

function Flashcards({ cards }: { cards: QuestionBank["flashcards"] }) {
  // Kolejka: "nie umiem" wraca na koniec, "umiem" wypada. Najprostsza forma powtórek (bez interwałów).
  const [queue, setQueue] = useState(() => shuffle(cards.map((_, i) => i)));
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);

  if (queue.length === 0) {
    return (
      <div className="rounded border p-6 text-center">
        <p className="text-lg font-semibold">Wszystkie {cards.length} fiszek opanowane 🎉</p>
        <button onClick={() => { setQueue(shuffle(cards.map((_, i) => i))); setKnown(0); }} className="mt-2 rounded border px-3 py-1 text-sm">Jeszcze raz</button>
      </div>
    );
  }
  const card = cards[queue[0]];
  function answer(knew: boolean) {
    setFlipped(false);
    setQueue(([head, ...rest]) => (knew ? rest : [...rest, head]));
    if (knew) setKnown((k) => k + 1);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm opacity-70">Opanowane {known}/{cards.length} · w kolejce {queue.length}</p>
      <button onClick={() => setFlipped((f) => !f)} className="block min-h-48 w-full rounded-lg border p-6 text-left shadow-sm">
        {flipped ? <Markdown>{card.back}</Markdown> : <p className="text-lg font-medium">{card.front}</p>}
        {!flipped && <p className="mt-4 text-xs opacity-60">Kliknij, aby odwrócić</p>}
      </button>
      {flipped && (
        <div className="flex gap-2">
          <button onClick={() => answer(false)} className="flex-1 rounded border border-red-500 px-3 py-2 text-sm">Nie umiem, powtórz</button>
          <button onClick={() => answer(true)} className="flex-1 rounded border border-green-600 px-3 py-2 text-sm">Umiem</button>
        </div>
      )}
    </div>
  );
}
