// Tryb z obowiązkową weryfikacją emaila (REQUIRE_EMAIL_VERIFICATION=true). Tryb domyślny: auth-open.test.ts.
// Test integracyjny konfiguracji Better Auth na Postgresie w pamięci (PGlite) z prawdziwymi migracjami.
// Sprawdza to, czego nie da się sprawdzić bez bazy: mapowanie tabel (usePlural, snake_case),
// weryfikację emaila, reset hasła z unieważnieniem sesji, allowlistę i przejęcie analiz przez admina.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

const pg = new PGlite();
const testDb = drizzle({ client: pg, schema });
vi.mock("@/db", () => ({ db: () => testDb, schema }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
// after() działa tylko w żądaniu Next.js; w teście wykonujemy od razu.
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));

// Zamiast Resend: skrzynka w pamięci, z której wyciągamy linki.
const outbox: { to: string; text: string }[] = [];
vi.mock("./email", async (orig) => ({
  ...(await orig<typeof import("./email")>()),
  sendEmail: async (m: { to: string; text: string }) => void outbox.push(m),
}));

process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef0123456789";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.ALLOWED_EMAILS = "admin@x.pl, @firma.pl";
process.env.ADMIN_EMAIL = "admin@x.pl";
process.env.REQUIRE_EMAIL_VERIFICATION = "true";

const { auth } = await import("./auth");
const api = () => auth().api;

function lastToken(to: string) {
  const mail = outbox.filter((m) => m.to === to).at(-1);
  const url = mail?.text.match(/https?:\/\/\S+/)?.[0];
  if (!url) throw new Error(`brak maila do ${to}`);
  const u = new URL(url);
  return u.searchParams.get("token") ?? u.pathname.split("/").at(-1)!;
}

async function signIn(email: string, password: string) {
  return api().signInEmail({ body: { email, password }, asResponse: true });
}

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "drizzle" });
  // Analiza sprzed kont (bez właściciela): powinna trafić do admina po weryfikacji emaila.
  await testDb.insert(schema.analyses).values({
    slug: "stara", cacheKey: "k-stara", extractionSource: "pasted", model: "t", title: "Stara", data: {},
  });
});

describe("Better Auth", () => {
  it("nie zakłada konta spoza ALLOWED_EMAILS", async () => {
    // Przy requireEmailVerification Better Auth odpowiada "sukcesem" także wtedy, gdy hook odrzuci rejestrację
    // (ochrona przed enumeracją: odpowiedź nie zdradza, czy adres jest zajęty lub zablokowany).
    // Dlatego sprawdzamy skutki: brak wiersza w bazie i brak maila.
    await api().signUpEmail({ body: { email: "obcy@gmail.com", password: "dlugiehaslo1", name: "x" } }).catch(() => null);
    expect(await testDb.select().from(schema.users)).toHaveLength(0);
    expect(outbox).toHaveLength(0);
  });

  it("rejestracja → brak logowania przed weryfikacją → weryfikacja → logowanie", async () => {
    await api().signUpEmail({ body: { email: "ktos@firma.pl", password: "dlugiehaslo1", name: "ktos" } });
    expect((await signIn("ktos@firma.pl", "dlugiehaslo1")).status).toBe(403); // EMAIL_NOT_VERIFIED

    await api().verifyEmail({ query: { token: lastToken("ktos@firma.pl") } });
    const res = await signIn("ktos@firma.pl", "dlugiehaslo1");
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toMatch(/session_token=.*HttpOnly/i);
    expect((await signIn("ktos@firma.pl", "zlehaslo1234")).status).toBe(401);
  });

  it("reset hasła zmienia hasło i kasuje sesje", async () => {
    await api().requestPasswordReset({ body: { email: "ktos@firma.pl", redirectTo: "/nowe-haslo" } });
    await api().resetPassword({ body: { newPassword: "nowehaslo123", token: lastToken("ktos@firma.pl") } });
    expect(await testDb.select().from(schema.sessions)).toHaveLength(0);
    expect((await signIn("ktos@firma.pl", "dlugiehaslo1")).status).toBe(401);
    expect((await signIn("ktos@firma.pl", "nowehaslo123")).status).toBe(200);
  });

  it("reset dla nieistniejącego konta odpowiada tak samo (brak user enumeration)", async () => {
    const r = await api().requestPasswordReset({ body: { email: "nikt@firma.pl", redirectTo: "/nowe-haslo" } });
    expect(r.status).toBe(true);
  });

  it("admin przejmuje stare analizy dopiero po weryfikacji emaila", async () => {
    await api().signUpEmail({ body: { email: "admin@x.pl", password: "dlugiehaslo1", name: "admin" } });
    expect(await testDb.select().from(schema.userAnalyses)).toHaveLength(0);
    await api().verifyEmail({ query: { token: lastToken("admin@x.pl") } });
    const owned = await testDb.select().from(schema.userAnalyses);
    expect(owned).toHaveLength(1);
  });
});
