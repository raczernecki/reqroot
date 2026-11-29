/**
 * ALLOWED_EMAILS: lista adresów lub domen oddzielonych przecinkami, np. "ja@x.pl, @firma.pl".
 * Pusta lub nieustawiona zmienna = rejestracja otwarta dla wszystkich.
 * Czysta funkcja bez I/O, więc łatwo ją przetestować.
 */
export function isEmailAllowed(email: string, list: string | undefined): boolean {
  const rules = (list ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (rules.length === 0) return true;
  const e = email.trim().toLowerCase();
  return rules.some((r) => (r.startsWith("@") ? e.endsWith(r) : e === r));
}
