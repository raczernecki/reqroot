import { describe, expect, it } from "vitest";
import { extractJob, fetchJob } from "./fetch-job";

describe("extractJob", () => {
  it("czyta JobPosting z JSON-LD, także w @graph", () => {
    const html = `<script type="application/ld+json">{"@graph":[{"@type":"Organization"},{"@type":"JobPosting","title":"Senior React Dev","description":"<p>React i TypeScript</p>"}]}</script>`;
    const job = extractJob(html);
    expect(job.source).toBe("json-ld");
    expect(job.title).toBe("Senior React Dev");
    expect(job.text).toContain("React i TypeScript");
  });
});

describe("fetchJob (SSRF)", () => {
  it.each(["http://169.254.169.254/latest", "http://localhost:3000", "http://127.0.0.1", "http://[::1]/", "file:///etc/passwd", "http://10.0.0.5"])(
    "blokuje %s",
    async (url) => {
      await expect(fetchJob(url)).rejects.toThrow();
    },
  );
});
