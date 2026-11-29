import { extractText } from "unpdf";
import mammoth from "mammoth";

/**
 * Limit 4 MB: Vercel Functions przyjmują ciało żądania do 4,5 MB, a multipart dokłada narzut.
 * Większy plik i tak by nie dotarł (413 od platformy, zanim nasz kod go zobaczy).
 */
export const CV_MAX_BYTES = 4 * 1024 * 1024;
const TEXT_MAX_CHARS = 100_000;

export const CV_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export class CvError extends Error {}

/**
 * Typ pliku po "magicznych bajtach", nie po rozszerzeniu ani Content-Type.
 * Oba ostatnie ustawia klient, więc można je dowolnie podrobić (np. HTML udający PDF).
 * PDF zaczyna się od "%PDF-", a DOCX to archiwum ZIP ("PK\x03\x04").
 */
export function sniffCvType(bytes: Uint8Array): keyof typeof CV_TYPES | null {
  const head = String.fromCharCode(...bytes.subarray(0, 5));
  if (head === "%PDF-") return "pdf";
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return "docx";
  return null;
}

/** Nazwa pliku od użytkownika trafia do nagłówka Content-Disposition, więc czyścimy ją z niebezpiecznych znaków. */
export function safeFileName(name: string, kind: keyof typeof CV_TYPES): string {
  const base = name.replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 80) || "cv";
  return `${base}.${kind}`;
}

/** Normalizacja tekstu: zbite spacje i puste linie, limit długości. */
export function normalizeCvText(text: string): string {
  return text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, TEXT_MAX_CHARS);
}

export async function parseCv(name: string, bytes: Uint8Array) {
  if (bytes.byteLength === 0) throw new CvError("Plik jest pusty.");
  if (bytes.byteLength > CV_MAX_BYTES) throw new CvError("Plik jest za duży (maksymalnie 4 MB).");
  const kind = sniffCvType(bytes);
  if (!kind) throw new CvError("Obsługujemy tylko PDF i DOCX.");

  let text: string;
  try {
    if (kind === "pdf") {
      // Kopia bufora: pdf.js "przejmuje" (transfer) przekazaną tablicę, a my jeszcze zapisujemy oryginał.
      text = (await extractText(new Uint8Array(bytes), { mergePages: true })).text;
    } else {
      text = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
    }
  } catch {
    // Uszkodzony lub zaszyfrowany plik: komunikat dla usera, bez stack trace'a biblioteki.
    throw new CvError(`Nie udało się odczytać pliku ${kind.toUpperCase()}. Czy nie jest uszkodzony lub zabezpieczony hasłem?`);
  }
  text = normalizeCvText(text);
  // PDF ze skanu (sam obraz) nie ma warstwy tekstowej. OCR to osobny temat, więc uczciwie o tym mówimy.
  if (text.length < 50) throw new CvError("Nie znaleźliśmy tekstu w pliku. Jeśli to skan, wyeksportuj CV jako PDF z tekstem.");

  return { kind, mimeType: CV_TYPES[kind], fileName: safeFileName(name, kind), text };
}
