import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { findQuestionBank, getOwnedAnalysis, latestScores } from "@/lib/analysis-repo";
import { requireUser } from "@/lib/session";
import { QUESTION_BANK_VERSION } from "@/lib/training";
import { TrainingClient } from "@/components/training-client";

export default function Page({ params }: PageProps<"/analiza/[slug]/trening">) {
  return (
    <main className="mx-auto w-full max-w-3xl p-6 space-y-6">
      <Suspense fallback={<p>Wczytuję…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: { params: Promise<{ slug: string }> }) {
  await connection(); // bank i wyniki zmieniają się w trakcie treningu: zawsze świeże dane
  const [{ slug }, user] = await Promise.all([params, requireUser()]);
  const row = await getOwnedAnalysis(user.id, slug);
  if (!row) notFound();
  const [bank, scores] = await Promise.all([findQuestionBank(row.id, QUESTION_BANK_VERSION), latestScores(user.id, row.id)]);
  return (
    <>
      <nav className="flex gap-4 text-sm">
        <Link href={`/analiza/${slug}`} className="underline">← Wróć do analizy</Link>
      </nav>
      <h1 className="text-2xl font-bold">Trening: {row.data.title}</h1>
      <TrainingClient
        slug={slug}
        initialBank={bank}
        initialScores={scores}
        analysisQuestions={row.data.interviewQuestions.map((q) => ({ question: q.question, answer: q.sampleAnswer }))}
      />
    </>
  );
}
