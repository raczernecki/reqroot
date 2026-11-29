// Tryb domyślny: bez obowiązkowej weryfikacji emaila (REQUIRE_EMAIL_VERIFICATION nieustawione).
// Konto jest aktywne od razu, ale stare analizy admin przejmuje nadal tylko po kliknięciu linku z maila.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

const pg = new PGlite();
const testDb = drizzle({ client: pg, schema });
vi.mock("@/db", () => ({ db: () => testDb, schema }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => fn() }));

const outbox: { to: string; text: string }[] = [];
vi.mock("./email", async (orig) => ({
  ...(await orig<typeof import("./email")>()),
  sendEmail: async (m: { to: string; text: string }) => void outbox.push(m),
}));

process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef0123456789";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.ADMIN_EMAIL = "admin@x.pl";
delete process.env.REQUIRE_EMAIL_VERIFICATION;
delete process.env.ALLOWED_EMAILS;

const { auth } = await import("./auth");
const api = () => auth().api;

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "drizzle" });
  await testDb.insert(schema.analyses).values({ slug: "stara", cacheKey: "k", extractionSource: "pasted", model: "t", title: "Stara", data: {} });
});

describe("Better Auth bez obowiązkowej weryfikacji", () => {
  it("rejestracja od razu loguje i nie wysyła maila zwykłemu użytkownikowi", async () => {
    const r = await api().signUpEmail({ body: { email: "ktos@gmail.com", password: "dlugiehaslo1", name: "ktos" } });
    expect(r.token).toBeTruthy();
    const login = await api().signInEmail({ body: { email: "ktos@gmail.com", password: "dlugiehaslo1" }, asResponse: true });
    expect(login.status).toBe(200);
    expect(outbox).toHaveLength(0);
  });

  it("konto na adres admina NIE przejmuje starych analiz bez kliknięcia linku", async () => {
    // Scenariusz ataku: ktoś zakłada konto na adres admina, nie mając dostępu do jego skrzynki.
    const r = await api().signUpEmail({ body: { email: "admin@x.pl", password: "dlugiehaslo1", name: "admin" } });
    expect(r.token).toBeTruthy(); // konto działa...
    expect(await testDb.select().from(schema.userAnalyses)).toHaveLength(0); // ...ale bez starych analiz

    // Link weryfikacyjny poszedł tylko do admina; jego kliknięcie (dowód posiadania skrzynki) przypisuje analizy.
    expect(outbox.map((m) => m.to)).toEqual(["admin@x.pl"]);
    const token = new URL(outbox[0].text.match(/https?:\/\/\S+/)![0]).searchParams.get("token")!;
    await api().verifyEmail({ query: { token } });
    expect(await testDb.select().from(schema.userAnalyses)).toHaveLength(1);
  });
});
