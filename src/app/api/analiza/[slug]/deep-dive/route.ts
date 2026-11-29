import { NextResponse } from "next/server";
import { z } from "zod";
import { DEEP_DIVE_VERSION, generateDeepDive } from "@/lib/analyze";
import { findDeepDive, getAnalysisBySlug, saveDeepDive } from "@/lib/analysis-repo";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { toPublicError, type Stage } from "@/lib/errors";
import { getLLM } from "@/lib/llm";

// Pogłębienie to duże wywołanie (kilka tys. tokenów wyjścia), więc dajemy mu więcej czasu.
export const maxDuration = 300;

const Body = z.object({ topicIndex: z.number().int().min(0).max(20) });

export async function POST(req: Request, ctx: RouteContext<"/api/analiza/[slug]/deep-dive">) {
  const rl = await checkRateLimit(clientIp(req), "deep-dive");
  if (!rl.ok) return NextResponse.json({ error: rl.reason, code: "rate_limit" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Niepoprawny temat", code: "bad_request" }, { status: 400 });
  const { topicIndex } = parsed.data;
  const { slug } = await ctx.params;

  let stage: Stage = "db-read";
  try {
    const row = await getAnalysisBySlug(slug);
    if (!row || !row.data.studyPlan[topicIndex]) return NextResponse.json({ error: "Nie znaleziono tematu", code: "not_found" }, { status: 404 });

    // Cache: istniejące pogłębienie zwracamy bez wywołania modelu.
    const existing = await findDeepDive(row.id, topicIndex, DEEP_DIVE_VERSION);
    if (existing) return NextResponse.json({ deepDive: existing, cached: true });

    stage = "llm";
    const deepDive = await generateDeepDive({ analysis: row.data, topicIndex });
    stage = "db-write";
    const saved = await saveDeepDive({
      analysisId: row.id,
      topicIndex,
      topic: row.data.studyPlan[topicIndex].topic,
      model: getLLM().id,
      promptVersion: DEEP_DIVE_VERSION,
      data: deepDive,
    });
    return NextResponse.json({ deepDive: saved, cached: false });
  } catch (err) {
    const pub = toPublicError(err, stage);
    console.error(`[deep-dive] stage=${stage} code=${pub.code} msg=${pub.error}`, err);
    return NextResponse.json({ error: pub.error, code: pub.code }, { status: pub.status });
  }
}
