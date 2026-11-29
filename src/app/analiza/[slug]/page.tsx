import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisView } from "@/components/analysis-view";
import { getAnalysisBySlug, getCompanyResearch, getDeepDives } from "@/lib/analysis-repo";
import { DEEP_DIVE_VERSION } from "@/lib/analyze";
import { COMPANY_RESEARCH_VERSION } from "@/lib/company-research";

// Z Cache Components: statyczna "skorupa" (nagłówek, fallback) jest prerenderowana,
// a treść zależna od params dociąga się w <Suspense>. Sam odczyt z bazy jest
// cache'owany przez "use cache" w getAnalysisBySlug.
export default function Page({ params }: PageProps<"/analiza/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-5xl p-6 space-y-6">
      <nav className="flex gap-4 text-sm">
        <Link href="/" className="underline">← Nowa analiza</Link>
        <Link href="/analizy" className="underline">Twoje analizy</Link>
      </nav>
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
  // Równolegle: oba odczyty są niezależne.
  const [dd, research] = await Promise.all([getDeepDives(row.id, DEEP_DIVE_VERSION), getCompanyResearch(row.id, COMPANY_RESEARCH_VERSION)]);
  const deepDives = new Map(dd.map((d) => [d.topicIndex, d.data]));
  return (
    <>
      <p className="text-sm opacity-70">
        {row.sourceUrl && <a href={row.sourceUrl} className="underline" target="_blank" rel="noopener noreferrer nofollow">Źródło ogłoszenia</a>}
        {" · "}wygenerowano {row.createdAt.toLocaleDateString("pl-PL")} · {row.model}
      </p>
      <AnalysisView a={row.data} slug={slug} companyUrl={row.companyUrl} deepDives={deepDives} research={research} />
    </>
  );
}
