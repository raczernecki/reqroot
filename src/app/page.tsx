"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const POLL_MS = 3000;
// Kilka nieudanych odpytań z rzędu (np. chwilowy brak sieci w telefonie) nie przerywa czekania.
const MAX_POLL_FAILURES = 5;

type JobStatus = { status: "pending" | "done" | "failed"; slug: string | null; code: string | null; error: string | null };

/** JSON z odpowiedzi albo null. Gotcha: przy timeoucie/502 platforma oddaje HTML, a res.json() wtedy rzuca. */
async function readJson<T>(res: Response): Promise<T | null> {
  return res.headers.get("content-type")?.includes("application/json") ? ((await res.json()) as T) : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Home() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  // Flaga zamiast AbortController: pętla pollingu sprawdza ją co obrót i kończy się po odmontowaniu.
  const alive = useRef(true);

  const finishWithError = useCallback((msg: string) => {
    setError(msg);
    setLoading(false);
    // Usuwamy ?job= z adresu, żeby odświeżenie nie wznawiało zakończonego zadania.
    window.history.replaceState(null, "", "/");
  }, []);

  /** Odpytuje status zadania aż do wyniku. Analiza liczy się w tle, więc można zamknąć kartę i wrócić. */
  const poll = useCallback(
    async (jobId: string) => {
      setLoading(true);
      setError(null);
      const started = Date.now();
      // ?job=<id> w adresie: odświeżenie strony wznawia czekanie zamiast gubić wynik.
      window.history.replaceState(null, "", `/?job=${jobId}`);
      let failures = 0;
      while (alive.current) {
        setElapsed(Math.round((Date.now() - started) / 1000));
        try {
          const res = await fetch(`/api/analyze/jobs/${jobId}`, { cache: "no-store" });
          const data = await readJson<JobStatus & { error?: string }>(res);
          if (res.status === 404) return finishWithError("Nie znaleziono zadania analizy. Spróbuj ponownie.");
          if (!res.ok || !data) throw new Error(`HTTP ${res.status}`);
          failures = 0;
          if (data.status === "done" && data.slug) {
            // Wynik żyje pod własnym adresem: można go odświeżyć, zapisać w zakładkach, wysłać.
            router.push(`/analiza/${data.slug}`);
            return;
          }
          if (data.status === "failed") return finishWithError(data.code ? `${data.error} [${data.code}]` : (data.error ?? "Analiza nie powiodła się"));
        } catch {
          if (++failures >= MAX_POLL_FAILURES) return finishWithError("Błąd sieci podczas sprawdzania postępu. Analiza mogła się zakończyć: zajrzyj do „Twoje analizy”.");
        }
        await sleep(POLL_MS);
      }
    },
    [router, finishWithError],
  );

  // Wznowienie po odświeżeniu: czytamy ?job= z window.location zamiast useSearchParams,
  // bo useSearchParams przy cacheComponents wymagałby dodatkowej granicy <Suspense> wokół strony.
  useEffect(() => {
    alive.current = true;
    const jobId = new URLSearchParams(window.location.search).get("job");
    // Start w callbacku timera, nie synchronicznie w efekcie: poll() od razu ustawia stan,
    // a setState wprost w ciele efektu to zbędny dodatkowy render (reguła react-hooks/set-state-in-effect).
    const t = jobId ? setTimeout(() => void poll(jobId), 0) : undefined;
    return () => {
      alive.current = false;
      clearTimeout(t);
    };
  }, [poll]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setElapsed(0);
    const body = showPaste && text ? { text } : { url };
    try {
      const res = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await readJson<{ slug?: string; jobId?: string; error?: string; code?: string; fallback?: string }>(res);
      if (!data) return finishWithError(`Serwer zwrócił nieoczekiwaną odpowiedź (HTTP ${res.status})`);
      if (!res.ok) {
        if (data.fallback === "paste") setShowPaste(true);
        return finishWithError(data.code ? `${data.error} [${data.code}]` : (data.error ?? "Błąd"));
      }
      // Trafienie w cache: wynik jest od razu.
      if (data.slug) return router.push(`/analiza/${data.slug}`);
      if (data.jobId) return void poll(data.jobId);
      finishWithError("Serwer nie zwrócił ani wyniku, ani zadania");
    } catch {
      finishWithError("Błąd sieci, spróbuj ponownie");
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl p-6 space-y-6">
      <div className="pt-6 md:pt-12">
        <p className="mb-4 text-xs uppercase tracking-[0.14em] text-muted-foreground">Analiza ogłoszeń o pracę</p>
        <h1 className="text-4xl font-light leading-tight tracking-tight md:text-5xl">
          Wklej ogłoszenie,
          <span className="block font-bold">przygotuj się do rozmowy.</span>
        </h1>
        <p className="mt-4 font-light text-muted-foreground">
          Wymagania, technologie, widełki, plan nauki, pytania z odpowiedziami i trening z oceną AI.
        </p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <input className="w-full border border-border bg-background p-3" type="url" placeholder="https://… link do ogłoszenia" value={url} onChange={(e) => setUrl(e.target.value)} required={!showPaste} />
        <button type="button" className="block text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => setShowPaste((v) => !v)}>
          {showPaste ? "Użyj linku" : "Strona blokuje pobieranie? Wklej treść"}
        </button>
        {showPaste && <textarea className="h-48 w-full border border-border bg-background p-3" value={text} onChange={(e) => setText(e.target.value)} placeholder="Treść ogłoszenia (min. 200 znaków)" />}
        <button disabled={loading} className="bg-primary px-6 py-3 text-xs font-bold uppercase tracking-[0.1em] text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50">
          {loading ? `Analizuję… ${elapsed > 0 ? `${elapsed} s` : ""}` : "Analizuj"}
        </button>
      </form>
      {loading && (
        <p className="text-sm text-muted-foreground">
          Pełna analiza trwa zwykle 1–4 minuty. Liczy się w tle: możesz zamknąć kartę, wynik pojawi się w „Twoje analizy”.
        </p>
      )}
      {error && <p className="text-red-700 dark:text-red-400">{error}</p>}
    </main>
  );
}
