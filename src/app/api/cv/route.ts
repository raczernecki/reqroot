import { NextResponse } from "next/server";
import { CvError, parseCv } from "@/lib/cv";
import { deleteCv, getCvFile, saveCv } from "@/lib/cv-repo";
import { checkRateLimit } from "@/lib/rate-limit";
import { apiUser, unauthorized } from "@/lib/session";

// Parsowanie PDF potrafi chwilę potrwać przy dłuższych plikach.
export const maxDuration = 60;

/** Wgranie CV (multipart/form-data, pole "file"). */
export async function POST(req: Request) {
  const user = await apiUser(req);
  if (!user) return unauthorized();
  const rl = await checkRateLimit(user.id, "cv");
  if (!rl.ok) return NextResponse.json({ error: rl.reason, code: "rate_limit" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Wybierz plik", code: "bad_request" }, { status: 400 });

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const cv = await parseCv(file.name, bytes);
    await saveCv({ userId: user.id, fileName: cv.fileName, mimeType: cv.mimeType, data: Buffer.from(bytes), text: cv.text });
    return NextResponse.json({ ok: true, fileName: cv.fileName, chars: cv.text.length });
  } catch (err) {
    if (err instanceof CvError) return NextResponse.json({ error: err.message, code: "bad_file" }, { status: 422 });
    // Celowo bez treści CV w logach: to dane osobowe.
    console.error(`[cv] upload user=${user.id} błąd`, err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Nie udało się zapisać CV", code: "db" }, { status: 500 });
  }
}

/** Pobranie własnego CV. */
export async function GET(req: Request) {
  const user = await apiUser(req);
  if (!user) return unauthorized();
  const cv = await getCvFile(user.id);
  if (!cv) return NextResponse.json({ error: "Brak CV", code: "not_found" }, { status: 404 });
  return new Response(new Uint8Array(cv.data), {
    headers: {
      "Content-Type": cv.mimeType,
      // attachment: przeglądarka pobiera plik zamiast renderować go w naszym originie.
      // filename* (RFC 5987) obsługuje polskie znaki w nazwie.
      "Content-Disposition": `attachment; filename="cv.${cv.mimeType === "application/pdf" ? "pdf" : "docx"}"; filename*=UTF-8''${encodeURIComponent(cv.fileName)}`,
      // nosniff: przeglądarka nie "zgaduje" typu (np. nie uzna pliku za HTML i nie wykona skryptu).
      "X-Content-Type-Options": "nosniff",
      // Dane osobowe: żadnych pośrednich cache'y.
      "Cache-Control": "private, no-store",
    },
  });
}

/** Usunięcie CV (RODO: prawo do usunięcia danych). */
export async function DELETE(req: Request) {
  const user = await apiUser(req);
  if (!user) return unauthorized();
  await deleteCv(user.id);
  return NextResponse.json({ ok: true });
}
