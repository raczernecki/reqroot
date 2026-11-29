import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

const { userCvs } = schema;

// Każda funkcja przyjmuje userId i filtruje po nim: nie ma API "CV po id", więc nie ma czego zgadywać (IDOR).

export async function saveCv(input: { userId: string; fileName: string; mimeType: string; data: Buffer; text: string }) {
  const values = { ...input, sizeBytes: input.data.byteLength, uploadedAt: new Date() };
  // Upsert: jedno CV na użytkownika, nowe wgranie podmienia poprzednie.
  await db().insert(userCvs).values(values).onConflictDoUpdate({ target: userCvs.userId, set: values });
}

/** Metadane + tekst, bez pliku (żeby nie ciągnąć megabajtów do renderu strony). */
export async function getCvInfo(userId: string) {
  const [row] = await db()
    .select({ fileName: userCvs.fileName, sizeBytes: userCvs.sizeBytes, text: userCvs.text, uploadedAt: userCvs.uploadedAt })
    .from(userCvs)
    .where(eq(userCvs.userId, userId))
    .limit(1);
  return row ?? null;
}

export async function getCvFile(userId: string) {
  const [row] = await db()
    .select({ fileName: userCvs.fileName, mimeType: userCvs.mimeType, data: userCvs.data })
    .from(userCvs)
    .where(eq(userCvs.userId, userId))
    .limit(1);
  return row ?? null;
}

export async function deleteCv(userId: string) {
  await db().delete(userCvs).where(eq(userCvs.userId, userId));
}
