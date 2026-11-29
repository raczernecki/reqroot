import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { listAnalyses } from "@/lib/analysis-repo";

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-3xl p-6 space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-bold">Twoje analizy</h1>
        <Link href="/" className="text-sm underline">+ Nowa analiza</Link>
      </div>
      <Suspense fallback={<p>Wczytuję…</p>}>
        <List />
      </Suspense>
    </main>
  );
}

async function List() {
  // Lista zależy od danych w bazie, więc nie prerenderujemy jej w buildzie (tam nie ma jeszcze bazy
  // ani nowych analiz). connection() przenosi render na czas żądania, a dane i tak idą z "use cache".
  await connection();
  const rows = await listAnalyses();
  if (rows.length === 0) return <p className="opacity-70">Nie ma jeszcze żadnych analiz.</p>;
  return (
    <ul className="divide-y">
      {rows.map((r) => (
        <li key={r.slug} className="py-3">
          <Link href={`/analiza/${r.slug}`} className="font-semibold underline">{r.title}</Link>
          <div className="text-sm opacity-70">
            {r.company ?? "nieznana firma"} · {new Date(r.createdAt).toLocaleDateString("pl-PL")} · {r.model}
            {r.sourceUrl && <> · <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline">ogłoszenie</a></>}
          </div>
        </li>
      ))}
    </ul>
  );
}
