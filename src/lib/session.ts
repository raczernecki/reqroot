import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { auth } from "./auth";

/**
 * Bieżąca sesja albo null. Dzięki cookie cache zwykle bez zapytania do bazy.
 * Gotcha (Cache Components): headers() czyni render dynamicznym, więc komponent,
 * który to woła, musi siedzieć w <Suspense> (inaczej build zgłosi "uncached data outside Suspense").
 */
export async function getSession() {
  // Kolejność ma znaczenie: najpierw headers(). Przy prerenderze to tu render się "zawiesza"
  // (dynamiczna dziura), zanim dotkniemy auth() i bazy, której w buildzie może nie być.
  const h = await headers();
  // connection(): "dalej tylko przy prawdziwym żądaniu". Bez tego przy cacheComponents + partialPrefetching
  // Next potrafi prerenderować UserNav w runtime (headers() wtedy działa), a gdy cookie cache sesji
  // wygasł, zapytanie do Neona startuje i zostaje ucięte po końcu prerenderu:
  // "During prerendering, fetch() rejects…" (HANGING_PROMISE_REJECTION) w logach Better Auth.
  await connection();
  return auth().api.getSession({ headers: h });
}

/** Dla stron: brak sesji = przekierowanie na logowanie. Zwraca zalogowanego usera. */
export async function requireUser() {
  const s = await getSession();
  if (!s) redirect("/logowanie");
  return s.user;
}

/** Dla route handlerów: user albo null (handler zwraca wtedy 401). */
export async function apiUser(req: Request) {
  const s = await auth().api.getSession({ headers: req.headers });
  return s?.user ?? null;
}

/** Wspólna odpowiedź 401 dla API (ten sam kształt co w proxy.ts). */
export function unauthorized() {
  return Response.json({ error: "Zaloguj się", code: "unauthorized" }, { status: 401 });
}
