import { NextResponse } from "next/server";
import { findQuestionBank, getOwnedAnalysis, saveQuestionBank } from "@/lib/analysis-repo";
import { QUESTION_BANK_VERSION, generateQuestionBank } from "@/lib/training";
import { checkRateLimit } from "@/lib/rate-limit";
import { apiUser, unauthorized } from "@/lib/session";
import { toPublicError, type Stage } from "@/lib/errors";
import { getLLM } from "@/lib/llm";

export const maxDuration = 300;

export async function POST(req: Request, ctx: RouteContext<"/api/analiza/[slug]/question-bank">) {
  // Defense in depth: proxy już odrzuca anonimów, ale route sprawdza sam (potrzebuje też userId).
  const user = await apiUser(req);
  if (!user) return unauthorized();
  // Limit per użytkownik, nie per IP: IP bywa wspólne (biuro, NAT) i łatwo je zmienić.
  const rl = await checkRateLimit(user.id, "question-bank");
  if (!rl.ok) return NextResponse.json({ error: rl.reason, code: "rate_limit" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });
  const { slug } = await ctx.params;

  let stage: Stage = "db-read";
  try {
    const row = await getOwnedAnalysis(user.id, slug);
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
