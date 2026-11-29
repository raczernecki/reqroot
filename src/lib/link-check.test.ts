import { describe, expect, it } from "vitest";
import { isAllowedHost, verifyLinks } from "./link-check";

describe("isAllowedHost", () => {
  it.each([
    ["https://react.dev/reference/react/useMemo", true],
    ["https://www.typescriptlang.org/docs/", true],
    ["https://docs.docker.com/get-started/", true],
    ["https://docs.nestjs.com/guards", true],
    ["http://react.dev/", false], // tylko https
    ["https://random-blog.example/react", false],
    ["https://react.dev.evil.com/", false], // podszywanie się sufiksem
    ["javascript:alert(1)", false],
  ])("%s → %s", (url, ok) => expect(isAllowedHost(url)).toBe(ok));
});

describe("verifyLinks", () => {
  it("odrzuca linki spoza allowlisty bez żadnego zapytania sieciowego", async () => {
    await expect(verifyLinks([{ url: "https://random-blog.example/x" }])).resolves.toEqual([]);
  });
});
