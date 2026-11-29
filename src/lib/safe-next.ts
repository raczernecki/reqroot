/**
 * Bezpieczny cel przekierowania po zalogowaniu (?next=...).
 * Dopuszczamy tylko ścieżki względne w obrębie aplikacji. "//evil.com" i "/\evil.com"
 * przeglądarka potraktowałaby jak adres innej domeny (open redirect → phishing).
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}
