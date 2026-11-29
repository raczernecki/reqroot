"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type CvInfo = { fileName: string; sizeBytes: number; uploadedAt: string; preview: string; chars: number } | null;

const btn = "bg-primary px-6 py-3 text-xs font-bold uppercase tracking-[0.1em] text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50";
const MAX_MB = 4;

export function CvPanel({ cv }: { cv: CvInfo }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const file = new FormData(form).get("file");
    // Szybka walidacja w przeglądarce oszczędza wysyłkę 20 MB tylko po to, by dostać 413.
    // To wygoda, nie zabezpieczenie: serwer sprawdza wszystko jeszcze raz.
    if (file instanceof File && file.size > MAX_MB * 1024 * 1024) return setError(`Plik jest za duży (maksymalnie ${MAX_MB} MB).`);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/cv", { method: "POST", body: new FormData(form) });
      const data = await res.json().catch(() => ({ error: "Plik jest za duży albo serwer nie odpowiedział" }));
      if (!res.ok) return setError(data.code ? `${data.error} [${data.code}]` : data.error);
      form.reset();
      router.refresh(); // Server Component przeładuje metadane CV
    } catch {
      setError("Błąd sieci, spróbuj ponownie");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    await fetch("/api/cv", { method: "DELETE" });
    setBusy(false);
    router.refresh();
  }

  return (
    <section className="space-y-4 border border-border-subtle p-4">
      <h2 className="text-xl font-bold">CV</h2>
      {cv ? (
        <div className="space-y-2 text-sm">
          <p>
            <a href="/api/cv" className="font-semibold underline">{cv.fileName}</a>
            {" · "}{(cv.sizeBytes / 1024).toFixed(0)} KB · wgrano {new Date(cv.uploadedAt).toLocaleString("pl-PL")}
          </p>
          <details>
            <summary className="cursor-pointer text-muted-foreground">Odczytany tekst ({cv.chars} znaków)</summary>
            <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap border border-border-subtle p-3 text-xs">{cv.preview}{cv.chars > cv.preview.length ? "\n…" : ""}</pre>
          </details>
          <button type="button" onClick={remove} disabled={busy} className="text-sm underline underline-offset-4 disabled:opacity-50">Usuń CV</button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nie masz jeszcze wgranego CV.</p>
      )}
      <form onSubmit={upload} className="space-y-3">
        <input name="file" type="file" required accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="block w-full text-sm" />
        <button disabled={busy} className={btn}>{busy ? "Wysyłam…" : cv ? "Podmień CV" : "Wgraj CV"}</button>
      </form>
      {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
      <p className="text-xs text-muted-foreground">
        PDF lub DOCX, do {MAX_MB} MB. CV jest widoczne tylko dla Ciebie i na razie nie jest wysyłane do żadnego modelu AI.
        Usunięcie CV lub konta kasuje plik z bazy.
      </p>
    </section>
  );
}
