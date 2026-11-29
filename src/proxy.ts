import { NextResponse, type NextRequest } from "next/server";

// Tymczasowa bramka na etap "tylko dla mnie": HTTP Basic Auth.
// Zastąpimy ją prawdziwym logowaniem (np. Auth.js) przy multiuser.
// Gotcha: Basic Auth ma sens tylko po HTTPS (Vercel zapewnia to domyślnie).
export function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) {
    // Fail closed: brak skonfigurowanego hasła = brak dostępu, nie "otwarte dla wszystkich".
    return new NextResponse("APP_PASSWORD nie jest ustawione", { status: 503 });
  }
  const header = req.headers.get("authorization") ?? "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    const decoded = atob(encoded);
    const pass = decoded.slice(decoded.indexOf(":") + 1);
    if (timingSafeEqual(pass, password)) return NextResponse.next();
  }
  return new NextResponse("Wymagane logowanie", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Reqroot"' },
  });
}

// Porównanie w stałym czasie, żeby nie zdradzać długości wspólnego prefiksu (timing attack).
function timingSafeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
