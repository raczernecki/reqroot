// CV na Postgresie w pamięci (PGlite): bytea w obie strony, upsert i izolacja.
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

const pg = new PGlite();
const testDb = drizzle({ client: pg, schema });
vi.mock("@/db", () => ({ db: () => testDb, schema }));
const repo = await import("./cv-repo");

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "drizzle" });
  for (const id of ["alice", "bob"]) await testDb.insert(schema.users).values({ id, name: id, email: `${id}@x.pl` });
});

describe("cv-repo", () => {
  it("zapisuje i oddaje plik bajt w bajt (bytea)", async () => {
    const data = Buffer.from([0, 1, 2, 255, 0x5c, 0x78]); // zera, 0xFF i "\x" w środku: typowe pułapki kodowania
    await repo.saveCv({ userId: "alice", fileName: "a.pdf", mimeType: "application/pdf", data, text: "tekst" });
    expect((await repo.getCvFile("alice"))!.data.equals(data)).toBe(true);
  });

  it("nowe wgranie podmienia stare (jedno CV na konto)", async () => {
    await repo.saveCv({ userId: "alice", fileName: "b.pdf", mimeType: "application/pdf", data: Buffer.from("x"), text: "nowy" });
    expect((await repo.getCvInfo("alice"))!.fileName).toBe("b.pdf");
    expect(await testDb.select({ u: schema.userCvs.userId }).from(schema.userCvs)).toHaveLength(1);
  });

  it("izolacja: bob nie widzi CV alice; usunięcie konta kasuje CV", async () => {
    expect(await repo.getCvFile("bob")).toBeNull();
    await testDb.delete(schema.users).where(eq(schema.users.id, "alice"));
    expect(await repo.getCvInfo("alice")).toBeNull();
  });
});
