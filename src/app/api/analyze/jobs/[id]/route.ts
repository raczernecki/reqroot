import { NextResponse } from "next/server";
import { z } from "zod";
import { getJob } from "@/lib/analysis-jobs";
import { apiUser, unauthorized } from "@/lib/session";

/**
 * Status zadania analizy, odpytywany przez stronę główną (polling) co kilka sekund.
 * Bez rate limitu Upstash: to tani odczyt jednego wiersza, a limit zjadałby się przy samym czekaniu.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/analyze/jobs/[id]">) {
  const user = await apiUser(req);
  if (!user) return unauthorized();

  const { id } = await ctx.params;
  // Walidacja przed zapytaniem: niepoprawny uuid w Postgresie to wyjątek (500), a ma być zwykłe 404.
  if (!z.uuid().safeParse(id).success) return notFound();

  const job = await getJob(user.id, id);
  if (!job) return notFound();
  // no-store: status zmienia się w czasie, żadna warstwa (przeglądarka, CDN) nie może go zapamiętać.
  return NextResponse.json(job, { headers: { "Cache-Control": "no-store" } });
}

function notFound() {
  return NextResponse.json({ error: "Nie znaleziono zadania", code: "not_found" }, { status: 404 });
}
