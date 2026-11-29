import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchJob, FetchJobError } from "@/lib/fetch-job";
import { analyzeJob } from "@/lib/analyze";

export const maxDuration = 120; // generowanie trwa dziesiątki sekund

const Body = z.union([
  z.object({ url: z.url() }),
  z.object({ text: z.string().min(200).max(50_000), title: z.string().max(300).optional() }),
]);

export async function POST(req: Request) {
  // TODO: rate limiting per IP (Upstash Ratelimit) PRZED jakąkolwiek pracą.
  // To jest Twoja linia obrony przed rachunkiem z API.

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Podaj URL albo treść ogłoszenia" }, { status: 400 });

  try {
    const job = "url" in parsed.data
      ? await fetchJob(parsed.data.url)
      : { source: "pasted" as const, title: parsed.data.title ?? "", text: parsed.data.text };

    // TODO: cache — klucz = sha256(znormalizowany URL + treść); sprawdź w Postgresie przed wywołaniem modelu.
    const analysis = await analyzeJob(job.title, job.text);
    return NextResponse.json({ source: job.source, analysis });
  } catch (err) {
    if (err instanceof FetchJobError) return NextResponse.json({ error: err.message, fallback: "paste" }, { status: 422 });
    console.error(err);
    return NextResponse.json({ error: "Analiza nie powiodła się" }, { status: 500 });
  }
}
