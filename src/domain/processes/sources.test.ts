import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain Node script with no types.
import { compareSources, fingerprint, pageText } from "../../../scripts/check-sources.mjs";
import { citedSources } from "./registry";

const recorded = JSON.parse(readFileSync("docs/union-sources.json", "utf8")) as { checkedOn: string; sources: Array<{ title: string; url: string; hash: string }> };

describe("union source list", () => {
  it("lists exactly the pages the processes and key dates cite", () => {
    // If this fails, add or remove the page in docs/union-sources.json, then run: node scripts/check-sources.mjs --write
    expect(recorded.sources.map(({ title, url }) => ({ title, url }))).toEqual(citedSources());
  });

  it("only points at the Union's own sites, over https", () => {
    const hosts = new Set(["imperialcollegeunion.freshdesk.com", "eactivities.union.ic.ac.uk", "www.imperialcollegeunion.org", "www.cognitoforms.com"]);
    for (const s of recorded.sources) {
      const url = new URL(s.url);
      expect(url.protocol, s.url).toBe("https:");
      expect(hosts.has(url.hostname), s.url).toBe(true);
    }
    expect(recorded.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("page fingerprint", () => {
  const page = (body: string, extra = "") => `<html><head><style>p{}</style><script>var t=${extra || "1"}</script></head><body><nav>Home ${extra}</nav><article><h1>Claims</h1>${body}</article></body></html>`;

  it("reads only the article's text", () => {
    expect(pageText(page("<p>Up to &pound;50 &amp; no more.</p><!-- note -->"))).toBe("Claims Up to &pound;50 & no more.");
    expect(pageText("<div>No <b>article</b>\n here</div>")).toBe("No article here");
  });

  it("is the same when only scripts, navigation or spacing change, and differs when the words do", () => {
    const base = fingerprint(page("<p>Submit 10 working days before.</p>"));
    expect(fingerprint(page("<p>Submit  10 working\ndays before.</p>", "token-123"))).toBe(base);
    expect(fingerprint(page("<p>Submit 15 working days before.</p>"))).not.toBe(base);
    expect(base).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("compareSources", () => {
  const sources = [
    { title: "A", url: "https://a", hash: "1" },
    { title: "B", url: "https://b", hash: "2" },
    { title: "C", url: "https://c", hash: "3" },
    { title: "New", url: "https://d", hash: "" },
  ];

  it("separates changed pages from unreachable ones, and does not flag a page with no recorded hash", () => {
    const current = new Map([
      ["https://a", { hash: "1" }],
      ["https://b", { hash: "changed" }],
      ["https://c", { error: "HTTP 404" }],
      ["https://d", { hash: "x" }],
    ]);
    const { changed, unreachable } = compareSources(sources, current);
    expect(changed.map((s: { title: string }) => s.title)).toEqual(["B"]);
    expect(unreachable).toEqual([{ title: "C", url: "https://c", hash: "3", error: "HTTP 404" }]);
  });

  it("treats a page that was never fetched as unreachable", () => {
    expect(compareSources(sources.slice(0, 1), new Map()).unreachable).toHaveLength(1);
  });
});
