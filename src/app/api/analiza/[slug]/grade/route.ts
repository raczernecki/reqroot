import { NextResponse } from "next/server";
import { z } from "zod";
import { findQuestionBank, getOwnedAnalysis, saveAttempt } from "@/lib/analysis-repo";
import { QUESTION_BANK_VERSION, gradeAnswer } from "@/lib/training";
import { checkRateLimit } from "@/lib/rate-limit";
import { apiUser, unauthorized } from "@/lib/session";
import { toPublicError, type Stage } from "@/lib/errors";
import { getLLM } from "@/lib/llm";

export const maxDuration = 120;

// Klient wysyła tylko ODNIESIENIE do pytania, nie treść wzorcowej odpowiedzi.
// Wzorzec i kryteria serwer bierze z bazy, więc nie da się "podłożyć" łatwego wzorca.
const Body = z.object({
  ref: z.string().regex(/^(bank|analysis):\d{1,3}$/),
  answer: z.string().trim().min(10, "Odpowiedź jest za krótka").max(4000),
});

export async function POST(req: Request, ctx: RouteContext<"/api/analiza/[slug]/grade">) {
  // Defense in depth: proxy już odrzuca anonimów, ale route sprawdza sam (potrzebuje też userId).
  const user = await apiUser(req);
  if (!user) return unauthorized();
  // Limit per użytkownik, nie per IP: IP bywa wspólne (biuro, NAT) i łatwo je zmienić.
  const rl = await checkRateLimit(user.id, "grade");
  if (!rl.ok) return NextResponse.json({ error: rl.reason, code: "rate_limit" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Niepoprawne dane", code: "bad_request" }, { status: 400 });
  const { ref, answer } = parsed.data;
  const { slug } = await ctx.params;

  let stage: Stage = "db-read";
  try {
    const row = await getOwnedAnalysis(user.id, slug);
    if (!row) return NextResponse.json({ error: "Nie znaleziono analizy", code: "not_found" }, { status: 404 });

    const [kind, idxStr] = ref.split(":");
    const idx = Number(idxStr);
    let q: { question: string; answer: string; keyPoints: string[]; topic: string | null } | null = null;
    if (kind === "bank") {
      const bq = (await findQuestionBank(row.id, QUESTION_BANK_VERSION))?.questions[idx];
      if (bq) q = { question: bq.question, answer: bq.answer, keyPoints: bq.keyPoints, topic: bq.topic };
    } else {
      const aq = row.data.interviewQuestions[idx];
      if (aq) q = { question: aq.question, answer: aq.sampleAnswer, keyPoints: aq.whatTheyCheck ? [aq.whatTheyCheck] : [], topic: null };
    }
    if (!q) return NextResponse.json({ error: "Nie znaleziono pytania", code: "not_found" }, { status: 404 });

    stage = "llm";
    const grade = await gradeAnswer({
      level: row.data.seniority,
      position: row.data.title,
      question: q.question,
      referenceAnswer: q.answer,
      keyPoints: q.keyPoints,
      userAnswer: answer,
    });
    stage = "db-write";
    await saveAttempt({ userId: user.id, analysisId: row.id, questionRef: ref, topic: q.topic, userAnswer: answer, grade, model: getLLM().id });
    return NextResponse.json({ grade });
  } catch (err) {
    const pub = toPublicError(err, stage);
    console.error(`[grade] stage=${stage} code=${pub.code} msg=${pub.error}`, err);
    return NextResponse.json({ error: pub.error, code: pub.code }, { status: pub.status });
  }
}
