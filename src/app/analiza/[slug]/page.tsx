import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisView } from "@/components/analysis-view";
import { getAnalysisBySlug } from "@/lib/analysis-repo";

// Z Cache Components: statyczna "skorupa" (nagłówek, fallback) jest prerenderowana,
// a treść zależna od params dociąga się w <Suspense>. Sam odczyt z bazy jest
// cache'owany przez "use cache" w getAnalysisBySlug.
export default function Page({ params }: PageProps<"/analiza/[slug]">) {
  return (
    <main className="mx-auto max-w-3xl p-6 space-y-6">
      <Link href="/" className="text-sm underline">← Nowa analiza</Link>
      <Suspense fallback={<p>Wczytuję analizę…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const row = await getAnalysisBySlug(slug);
  if (!row) notFound();
  return (
    <>
      <p className="text-sm opacity-70">
        {row.sourceUrl && <a href={row.sourceUrl} className="underline" target="_blank" rel="noopener noreferrer nofollow">Źródło ogłoszenia</a>}
        {" · "}wygenerowano {row.createdAt.toLocaleDateString("pl-PL")} · {row.model}
      </p>
      <AnalysisView a={row.data} />
    </>
  );
}
