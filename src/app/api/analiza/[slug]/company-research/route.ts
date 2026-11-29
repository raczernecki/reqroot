import { NextResponse } from "next/server";
import { findCompanyResearch, getOwnedAnalysis, saveCompanyResearch } from "@/lib/analysis-repo";
import { COMPANY_RESEARCH_VERSION, ResearchInputError, researchCompany } from "@/lib/company-research";
import { checkRateLimit } from "@/lib/rate-limit";
import { apiUser, unauthorized } from "@/lib/session";
import { toPublicError, type Stage } from "@/lib/errors";

// Wyszukiwanie + strukturyzacja: zwykle 30-90 s, ale dajemy zapas.
export const maxDuration = 300;

export async function POST(req: Request, ctx: RouteContext<"/api/analiza/[slug]/company-research">) {
  // Defense in depth: proxy już odrzuca anonimów, ale route sprawdza sam (potrzebuje też userId).
  const user = await apiUser(req);
  if (!user) return unauthorized();
  // Limit per użytkownik, nie per IP: IP bywa wspólne (biuro, NAT) i łatwo je zmienić.
  const rl = await checkRateLimit(user.id, "company-research");
  if (!rl.ok) return NextResponse.json({ error: rl.reason, code: "rate_limit" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });
  const { slug } = await ctx.params;

  let stage: Stage = "db-read";
  try {
    const row = await getOwnedAnalysis(user.id, slug);
    if (!row) return NextResponse.json({ error: "Nie znaleziono analizy", code: "not_found" }, { status: 404 });
    const existing = await findCompanyResearch(row.id, COMPANY_RESEARCH_VERSION);
    if (existing) return NextResponse.json({ research: existing.data, researchedAt: existing.createdAt, cached: true });

    stage = "search";
    const { research, model } = await researchCompany(row.data, row.companyUrl);
    stage = "db-write";
    const saved = await saveCompanyResearch({ analysisId: row.id, model, promptVersion: COMPANY_RESEARCH_VERSION, data: research });
    return NextResponse.json({ research: saved?.data ?? research, researchedAt: saved?.createdAt ?? new Date(), cached: false });
  } catch (err) {
    if (err instanceof ResearchInputError) return NextResponse.json({ error: err.message, code: "no_company" }, { status: 422 });
    const pub = toPublicError(err, stage);
    console.error(`[company-research] stage=${stage} code=${pub.code} msg=${pub.error}`, err);
    return NextResponse.json({ error: pub.error, code: pub.code }, { status: pub.status });
  }
}
