import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("przepuszcza ścieżki aplikacji", () => {
    expect(safeNext("/analizy")).toBe("/analizy");
    expect(safeNext("/analiza/x?tab=1")).toBe("/analiza/x?tab=1");
  });
  it("odrzuca open redirect", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "", null, undefined]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});
