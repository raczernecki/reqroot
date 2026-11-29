"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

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
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-bold">Reqroot</h1>
        <Link href="/analizy" className="text-sm underline">Twoje analizy</Link>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <input className="w-full rounded border p-2" type="url" placeholder="https://… link do ogłoszenia" value={url} onChange={(e) => setUrl(e.target.value)} required={!showPaste} />
        <button type="button" className="text-sm underline" onClick={() => setShowPaste((v) => !v)}>
          {showPaste ? "Użyj linku" : "Strona blokuje pobieranie? Wklej treść"}
        </button>
        {showPaste && <textarea className="h-48 w-full rounded border p-2" value={text} onChange={(e) => setText(e.target.value)} placeholder="Treść ogłoszenia (min. 200 znaków)" />}
        <button disabled={loading} className="rounded bg-black px-4 py-2 text-white disabled:opacity-50">
          {loading ? "Analizuję… (do minuty)" : "Analizuj"}
        </button>
      </form>
      {error && <p className="text-red-600">{error}</p>}
    </main>
  );
}
