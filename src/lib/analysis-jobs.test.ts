// Zadania analizy w tle na prawdziwym Postgresie w pamięci (PGlite), z tymi samymi migracjami co produkcja:
// testujemy też indeks częściowy "jedno pending na użytkownika i ogłoszenie".
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

const pg = new PGlite();
const testDb = drizzle({ client: pg, schema });
vi.mock("@/db", () => ({ db: () => testDb, schema }));

const jobs = await import("./analysis-jobs");

const toError = () => ({ status: 502, code: "llm_output", error: "zły wynik" });

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "drizzle" });
  for (const id of ["alice", "bob"]) {
    await testDb.insert(schema.users).values({ id, name: id, email: `${id}@x.pl`, emailVerified: true });
  }
});

describe("zadania analizy", () => {
  it("drugie kliknięcie zwraca trwające zadanie zamiast zakładać nowe", async () => {
    const first = await jobs.startJob("alice", "k1");
    const again = await jobs.startJob("alice", "k1");
    expect(first.created).toBe(true);
    expect(again).toEqual({ id: first.id, created: false });
    // Ten sam klucz u innego użytkownika to osobne zadanie (własność jest per użytkownik).
    expect((await jobs.startJob("bob", "k1")).created).toBe(true);
  });

  it("udane zadanie zapisuje slug, a po zakończeniu można zacząć nowe", async () => {
    const { id } = await jobs.startJob("alice", "k2");
    await jobs.runJob(id, async () => "dev-123", toError);
    expect(await jobs.getJob("alice", id)).toMatchObject({ status: "done", slug: "dev-123" });
    expect((await jobs.startJob("alice", "k2")).created).toBe(true);
  });

  it("błąd zadania kończy się statusem failed z bezpiecznym komunikatem", async () => {
    const { id } = await jobs.startJob("alice", "k3");
    await jobs.runJob(id, async () => { throw new Error("stack trace z sekretami"); }, toError);
    expect(await jobs.getJob("alice", id)).toMatchObject({ status: "failed", code: "llm_output", error: "zły wynik" });
  });

  it("przekroczenie budżetu czasu daje failed/timeout zamiast wiecznego pending", async () => {
    const { id } = await jobs.startJob("alice", "k4");
    await jobs.runJob(id, () => new Promise(() => {}), toError, 20);
    expect(await jobs.getJob("alice", id)).toMatchObject({ status: "failed", code: "timeout" });
  });

  it("martwe zadanie (funkcja ubita) wygasa i zwalnia miejsce na nowe", async () => {
    const { id } = await jobs.startJob("alice", "k5");
    const old = new Date(Date.now() - jobs.STALE_AFTER_MS - 1000);
    await testDb.update(schema.analysisJobs).set({ createdAt: old }).where(eq(schema.analysisJobs.id, id));
    expect(await jobs.getJob("alice", id)).toMatchObject({ status: "failed", code: "timeout" });
    expect((await jobs.startJob("alice", "k5")).created).toBe(true);
  });

  it("status cudzego zadania wygląda jak nieistniejący (IDOR → 404)", async () => {
    const { id } = await jobs.startJob("alice", "k6");
    expect(await jobs.getJob("bob", id)).toBeNull();
  });
});
