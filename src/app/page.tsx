"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const body = showPaste && text ? { text } : { url };
    try {
      const res = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) {
        setError(data.code ? `${data.error} [${data.code}]` : data.error);
        if (data.fallback === "paste") setShowPaste(true);
        return;
      }
      // Wynik żyje pod własnym adresem: można go odświeżyć, zapisać w zakładkach, wysłać.
      router.push(`/analiza/${data.slug}`);
    } catch {
      setError("Błąd sieci, spróbuj ponownie");
    } finally {
      setLoading(false);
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
          {loading ? "Analizuję… (do minuty)" : "Analizuj"}
        </button>
      </form>
      {error && <p className="text-red-700 dark:text-red-400">{error}</p>}
    </main>
  );
}
