import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "./markdown";

const html = (md: string) => renderToStaticMarkup(<Markdown>{md}</Markdown>);

describe("Markdown (treść od modelu = niezaufana)", () => {
  it("koloruje bloki kodu", () => {
    expect(html("```ts\nconst x: number = 1;\n```")).toContain("hljs");
  });
  it("nie renderuje surowego HTML-a", () => {
    const out = html('<img src=x onerror="alert(1)">');
    expect(out).not.toContain("<img");
  });
  it("wycina linki javascript:", () => {
    expect(html("[klik](javascript:alert(1))")).not.toContain("javascript:");
  });
  it("otwiera linki w nowej karcie z noopener", () => {
    expect(html("[MDN](https://developer.mozilla.org)")).toContain('rel="noopener noreferrer nofollow"');
  });
});
