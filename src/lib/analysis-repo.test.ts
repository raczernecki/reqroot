// Test integracyjny izolacji analiz na prawdziwym Postgresie w pamięci (PGlite = Postgres skompilowany do WASM).
// Te same pliki migracji co na produkcji, więc testujemy też SQL z drizzle/.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

// Poza Next.js API cache nie działa; w teście to no-op (testujemy logikę, nie cache).
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));

const pg = new PGlite();
const testDb = drizzle({ client: pg, schema });
vi.mock("@/db", () => ({ db: () => testDb, schema }));

const repo = await import("./analysis-repo");

const analysisData = { title: "Dev", company: "ACME" } as never;

async function addUser(id: string) {
  await testDb.insert(schema.users).values({ id, name: id, email: `${id}@x.pl`, emailVerified: true });
}

async function addAnalysis(slug: string) {
  return repo.saveAnalysis({
    slug, cacheKey: `key-${slug}`, sourceUrl: null, normalizedUrl: null,
    extractionSource: "pasted", model: "test", companyUrl: null, data: analysisData,
  });
}

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "drizzle" });
  await addUser("alice");
  await addUser("bob");
});

describe("izolacja analiz", () => {
  it("cudza analiza wygląda jak nieistniejąca (IDOR → null → 404)", async () => {
    const a = await addAnalysis("tylko-alice");
    await repo.linkAnalysisToUser("alice", a.id);
    expect(await repo.getOwnedAnalysis("alice", "tylko-alice")).not.toBeNull();
    expect(await repo.getOwnedAnalysis("bob", "tylko-alice")).toBeNull();
    expect(await repo.getOwnedAnalysis("bob", "nie-ma-takiej")).toBeNull();
  });

  it("wspólny cache: to samo ogłoszenie to jeden wiersz analizy, ale osobna własność", async () => {
    const first = await addAnalysis("wspolna");
    const again = await addAnalysis("wspolna"); // ten sam cacheKey → ON CONFLICT → istniejący wiersz
    expect(again.id).toBe(first.id);
    await repo.linkAnalysisToUser("alice", first.id);
    await repo.linkAnalysisToUser("bob", first.id);
    await repo.linkAnalysisToUser("bob", first.id); // idempotentnie
    expect((await repo.listAnalyses("bob")).map((r) => r.slug)).toEqual(["wspolna"]);
  });

  it("lista pokazuje tylko własne analizy", async () => {
    const slugs = (await repo.listAnalyses("alice")).map((r) => r.slug).sort();
    expect(slugs).toEqual(["tylko-alice", "wspolna"]);
  });

  it("wyniki treningu są prywatne mimo wspólnej analizy", async () => {
    const { id } = (await repo.getOwnedAnalysis("alice", "wspolna"))!;
    const grade = { score: 80 } as never;
    await repo.saveAttempt({ userId: "alice", analysisId: id, questionRef: "bank:1", topic: null, userAnswer: "x", grade, model: "t" });
    expect(await repo.latestScores("alice", id)).toEqual({ "bank:1": 80 });
    expect(await repo.latestScores("bob", id)).toEqual({});
  });

  it("claimOrphans przypisuje tylko analizy bez właściciela i jest idempotentne", async () => {
    await addAnalysis("sierota");
    await addUser("admin");
    await repo.claimOrphans("admin");
    await repo.claimOrphans("admin");
    expect((await repo.listAnalyses("admin")).map((r) => r.slug)).toEqual(["sierota"]);
  });
});
