"use client";

import { useState } from "react";
import type { CompanyResearch } from "@/lib/schema";
import { Markdown } from "./markdown";

type State = { research: CompanyResearch; researchedAt: string };

const CATEGORY = {
  profile: "Profil",
  product: "Produkt i klienci",
  tech: "Technologia",
  culture: "Kultura pracy",
  news: "Aktualności",
  reviews: "Opinie",
} as const;

const CONFIDENCE = {
  high: { label: "wysoka pewność dopasowania", cls: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200" },
  medium: { label: "średnia pewność dopasowania", cls: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" },
  low: { label: "niska pewność: sprawdź, czy to ta firma", cls: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200" },
} as const;

export function CompanyResearchPanel({ slug, initial }: { slug: string; initial: State | null }) {
  const [state, setState] = useState<State | null>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/analiza/${slug}/company-research`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) setError(json.code ? `${json.error} [${json.code}]` : json.error);
      else setState({ research: json.research, researchedAt: String(json.researchedAt) });
    } catch {
      setError("Błąd sieci, spróbuj ponownie");
    } finally {
      setLoading(false);
    }
  }

  if (!state) {
    return (
      <div className="mt-4">
        <button onClick={run} disabled={loading} className="bg-primary px-3 py-1 text-sm text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50">
          {loading ? "Szukam w sieci… (do 2 min)" : "Zbadaj firmę w sieci (ze źródłami)"}
        </button>
        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      </div>
    );
  }

  const r = state.research;
  const conf = CONFIDENCE[r.confidence];
  // Grupowanie faktów po kategorii, w stałej kolejności.
  const groups = (Object.keys(CATEGORY) as (keyof typeof CATEGORY)[])
    .map((c) => ({ c, facts: r.facts.filter((f) => f.category === c) }))
    .filter((g) => g.facts.length > 0);

  return (
    <div className="mt-4 border p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-semibold">Research: {r.identifiedCompany}</h4>
        <span className={`px-2 py-0.5 text-xs font-medium ${conf.cls}`}>{conf.label}</span>
        <span className="text-xs opacity-60">stan na {new Date(state.researchedAt).toLocaleDateString("pl-PL")}</span>
      </div>
      <Markdown className="mt-2">{r.summary}</Markdown>

      {groups.map((g) => (
        <div key={g.c} className="mt-3">
          <p className="font-medium">{CATEGORY[g.c]}</p>
          <ul className="list-disc pl-5">
            {g.facts.map((f) => (
              <li key={f.text}>
                {f.text}{" "}
                {f.sources.map((n) => (
                  <a key={n} href={`#zrodlo-${n}`} className="align-super text-xs text-link">[{n}]</a>
                ))}
              </li>
            ))}
          </ul>
        </div>
      ))}

      {r.interviewAngles.length > 0 && (
        <div className="mt-3">
          <p className="font-medium">Jak to wykorzystać na rozmowie</p>
          <ul className="list-disc pl-5">{r.interviewAngles.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
      {r.caveats.length > 0 && (
        <div className="mt-3">
          <p className="font-medium">Niepewne lub nieustalone</p>
          <ul className="list-disc pl-5 opacity-80">{r.caveats.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}

      {r.sources.length > 0 && (
        <div className="mt-3">
          <p className="font-medium">Źródła ({r.sources.length})</p>
          <ol className="mt-1 list-decimal pl-5">
            {r.sources.map((s, i) => (
              <li key={s.url} id={`zrodlo-${i + 1}`} className="break-words">
                {s.url.startsWith("https://") ? (
                  <a href={s.url} className="underline" target="_blank" rel="noopener noreferrer nofollow">{s.title}</a>
                ) : (
                  s.title
                )}{" "}
                <span className="opacity-60">({hostname(s.url)})</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="mt-3 text-xs opacity-60">Fakty pochodzą z wyników wyszukiwarki i mogą być nieaktualne. Zweryfikuj kluczowe informacje w źródłach.</p>
    </div>
  );
}

function hostname(u: string): string {
  try {
    return new URL(u).hostname;
  } catch {
    return "";
  }
}
