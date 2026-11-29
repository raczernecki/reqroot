import { NextResponse } from "next/server";
import { findQuestionBank, getAnalysisBySlug, saveQuestionBank } from "@/lib/analysis-repo";
import { QUESTION_BANK_VERSION, generateQuestionBank } from "@/lib/training";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { toPublicError, type Stage } from "@/lib/errors";
import { getLLM } from "@/lib/llm";

export const maxDuration = 300;

export async function POST(req: Request, ctx: RouteContext<"/api/analiza/[slug]/question-bank">) {
  const rl = await checkRateLimit(clientIp(req), "question-bank");
  if (!rl.ok) return NextResponse.json({ error: rl.reason, code: "rate_limit" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });
  const { slug } = await ctx.params;

  let stage: Stage = "db-read";
  try {
    const row = await getAnalysisBySlug(slug);
    if (!row) return NextResponse.json({ error: "Nie znaleziono analizy", code: "not_found" }, { status: 404 });
    const existing = await findQuestionBank(row.id, QUESTION_BANK_VERSION);
    if (existing) return NextResponse.json({ bank: existing, cached: true });

    stage = "llm";
    const bank = await generateQuestionBank(row.data);
    stage = "db-write";
    const saved = await saveQuestionBank({ analysisId: row.id, model: getLLM().id, promptVersion: QUESTION_BANK_VERSION, data: bank });
    return NextResponse.json({ bank: saved, cached: false });
  } catch (err) {
    const pub = toPublicError(err, stage);
    console.error(`[question-bank] stage=${stage} code=${pub.code} msg=${pub.error}`, err);
    return NextResponse.json({ error: pub.error, code: pub.code }, { status: pub.status });
  }
}
