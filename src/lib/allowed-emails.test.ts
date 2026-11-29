import { describe, expect, it } from "vitest";
import { isEmailAllowed } from "./allowed-emails";

describe("isEmailAllowed", () => {
  it("pusta lista = rejestracja otwarta", () => {
    expect(isEmailAllowed("a@b.pl", undefined)).toBe(true);
    expect(isEmailAllowed("a@b.pl", " , ")).toBe(true);
  });
  it("dokładny adres, bez względu na wielkość liter", () => {
    expect(isEmailAllowed("Ja@X.pl", "ja@x.pl")).toBe(true);
    expect(isEmailAllowed("ty@x.pl", "ja@x.pl")).toBe(false);
  });
  it("domena z @ na początku", () => {
    expect(isEmailAllowed("ktos@firma.pl", "ja@x.pl, @firma.pl")).toBe(true);
    // Gotcha: samo endsWith("firma.pl") wpuściłoby "zlafirma.pl".
    expect(isEmailAllowed("ktos@zlafirma.pl", "@firma.pl")).toBe(false);
  });
});
