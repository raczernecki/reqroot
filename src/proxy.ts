import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";

// Strony dostępne bez logowania. Wszystko inne wymaga sesji.
const PUBLIC_PAGES = new Set(["/logowanie", "/rejestracja", "/zapomnialem-hasla", "/nowe-haslo"]);

/**
 * Bramka logowania (zastępuje Basic Auth z etapu "tylko dla mnie").
 * Next.js 16 uruchamia proxy w runtime Node, więc możemy sprawdzić sesję naprawdę,
 * a nie tylko obecność cookie. Dzięki cookie cache to zwykle sama weryfikacja podpisu, bez bazy.
 *
 * To pierwsza linia obrony, nie jedyna: każdy route handler i tak sprawdza usera sam
 * (defense in depth), bo matcher proxy łatwo przypadkiem zawęzić.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // Endpointy Better Auth (logowanie, rejestracja, link z maila) muszą działać bez sesji.
  if (pathname.startsWith("/api/auth/")) return NextResponse.next();

  const session = await auth().api.getSession({ headers: req.headers });

  if (PUBLIC_PAGES.has(pathname)) {
    // Zalogowany nie potrzebuje formularza logowania.
    return session ? NextResponse.redirect(new URL("/", req.url)) : NextResponse.next();
  }
  if (session) return NextResponse.next();

  // API: 401 w JSON-ie (fetch w kliencie nie powinien dostać HTML-a strony logowania).
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Zaloguj się", code: "unauthorized" }, { status: 401 });
  }
  const login = new URL("/logowanie", req.url);
  // Powrót po zalogowaniu. Tylko ścieżka względna: pełny URL w parametrze to klasyczny open redirect.
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
