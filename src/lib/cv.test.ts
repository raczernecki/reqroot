import { describe, expect, it } from "vitest";
import { CvError, normalizeCvText, parseCv, safeFileName, sniffCvType } from "./cv";

/** Minimalny poprawny PDF z jedną linią tekstu (z wyliczoną tabelą xref), bez plików-fixture. */
function makePdf(text: string): Uint8Array {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}

describe("sniffCvType", () => {
  it("rozpoznaje po magicznych bajtach, nie po nazwie", () => {
    expect(sniffCvType(new TextEncoder().encode("%PDF-1.7"))).toBe("pdf");
    expect(sniffCvType(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]))).toBe("docx");
    expect(sniffCvType(new TextEncoder().encode("<html><script>"))).toBeNull();
  });
});

describe("safeFileName", () => {
  it("usuwa znaki, które mogłyby rozbić nagłówek, i wymusza rozszerzenie z treści", () => {
    // Bez cudzysłowów i CR/LF nie da się "wstrzyknąć" nagłówka HTTP (header injection).
    expect(safeFileName('CV "Łukasz"\r\nX-Evil: 1.exe', "pdf")).toBe("CV ŁukaszX-Evil 1.pdf");
    expect(safeFileName("../../etc/passwd", "docx")).not.toContain("/");
    expect(safeFileName("???", "pdf")).toBe("cv.pdf");
  });
});

describe("normalizeCvText", () => {
  it("zbija spacje i nadmiarowe puste linie", () => {
    expect(normalizeCvText("  a   b\n\n\n\nc  ")).toBe("a b\n\nc");
  });
});

describe("parseCv", () => {
  it("wyciąga tekst z PDF", async () => {
    const cv = await parseCv("moje cv.pdf", makePdf("Jan Kowalski Senior TypeScript Developer, 8 lat doswiadczenia w Node.js"));
    expect(cv.kind).toBe("pdf");
    expect(cv.fileName).toBe("moje cv.pdf");
    expect(cv.text).toContain("Senior TypeScript Developer");
  });
  it("odrzuca podrobiony typ, pusty plik i PDF bez tekstu", async () => {
    await expect(parseCv("cv.pdf", new TextEncoder().encode("<html>nie pdf</html>"))).rejects.toBeInstanceOf(CvError);
    await expect(parseCv("cv.pdf", new Uint8Array())).rejects.toThrow("pusty");
    await expect(parseCv("cv.pdf", makePdf("krotko"))).rejects.toThrow("skan");
  });
});
