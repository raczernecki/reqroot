import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AnalysisView } from "@/components/analysis-view";
import { getCompanyResearch, getDeepDives, getOwnedAnalysis } from "@/lib/analysis-repo";
import { requireUser } from "@/lib/session";
import { DEEP_DIVE_VERSION } from "@/lib/analyze";
import { COMPANY_RESEARCH_VERSION } from "@/lib/company-research";

// Z Cache Components: statyczna "skorupa" (nagłówek, fallback) jest prerenderowana,
// a treść zależna od params dociąga się w <Suspense>. Sam odczyt z bazy jest
// cache'owany przez "use cache", a własność sprawdza getOwnedAnalysis (bez cache).
export default function Page({ params }: PageProps<"/analiza/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-5xl p-6 space-y-6">
      <Suspense fallback={<p>Wczytuję analizę…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, user] = await Promise.all([params, requireUser()]);
  // Cudza analiza = 404, tak samo jak nieistniejąca.
  const row = await getOwnedAnalysis(user.id, slug);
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
