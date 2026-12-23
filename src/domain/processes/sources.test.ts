import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain Node script with no types.
import { compareSources, fingerprint, inBatches, pageText, rawFingerprint, readSource } from "../../../scripts/check-sources.mjs";
import { citedSources } from "./registry";

const recorded = JSON.parse(readFileSync("docs/union-sources.json", "utf8")) as { checkedOn: string; sources: Array<{ title: string; url: string; hash: string; check?: string }> };

describe("union source list", () => {
  it("lists exactly the pages the processes and key dates cite", () => {
    // If this fails, add or remove the page in docs/union-sources.json, then run: node scripts/check-sources.mjs --write
    expect(recorded.sources.map(({ title, url }) => ({ title, url }))).toEqual(citedSources());
  });

  it("only points at the Union's own sites, over https", () => {
    const hosts = new Set(["imperialcollegeunion.freshdesk.com", "eactivities.union.ic.ac.uk", "www.imperialcollegeunion.org", "www.cognitoforms.com"]);
    for (const s of recorded.sources) {
      for (const address of [s.url, ...(s.check ? [s.check] : [])]) {
        const url = new URL(address);
        expect(url.protocol, address).toBe("https:");
        expect(hosts.has(url.hostname), address).toBe(true);
      }
      expect(s.hash, s.url).toMatch(/^[0-9a-f]{16}$/);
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

describe("a Freshdesk page, which has no article element", () => {
  const page = (body: string, around: string, title = "Food") =>
    `<html><body><div class="fw-popular-articles-search">Search ${around}</div><section class="fw-page-title-wrapper"><h1 class="fw-page-title">${title}</h1><p>Modified on Fri, 31 Jul</p></section><div class="fw-content fw-content--single-article line-numbers">${body}</div><div class="fw-feedback">Was this helpful?</div><aside class="sidebar">Related: ${around}</aside><footer>${around}</footer></body></html>`;

  it("reads only the article", () => {
    expect(pageText(page("<p>Tell the Union 10 days before.</p>", "Minibus guide"))).toBe("Food Modified on Fri, 31 Jul Tell the Union 10 days before.");
  });

  it("is unchanged when related links and navigation change, and changes with the article", () => {
    const base = fingerprint(page("<p>Tell the Union 10 days before.</p>", "Minibus guide"));
    expect(fingerprint(page("<p>Tell the Union 10 days before.</p>", "A brand new related article"))).toBe(base);
    expect(fingerprint(page("<p>Tell the Union 15 days before.</p>", "Minibus guide"))).not.toBe(base);
    expect(fingerprint(page("<p>Tell the Union 10 days before.</p>", "Minibus guide", "Food and alcohol"))).not.toBe(base);
  });
});

describe("a source checked through another address", () => {
  it("the Committee Admin Form is checked by its definition, since the page itself is filled in by a script", () => {
    const form = recorded.sources.find((s) => s.url.includes("cognitoforms.com"));
    expect(form?.check).toMatch(/^https:\/\/www\.cognitoforms\.com\/svc\/load-form\/form-def\//);
  });

  it("fingerprints the content file, and still reports the page people are sent to when it breaks", async () => {
    const source = { title: "Form", url: "https://page", check: "https://content", hash: "" };
    const get = (bodies: Record<string, { body?: string; error?: string }>) => async (url: string) => bodies[url];
    expect(await readSource(source, get({ "https://page": { body: "<title>Form</title>" }, "https://content": { body: "fields" } }))).toEqual({ hash: rawFingerprint("fields") });
    expect(await readSource(source, get({ "https://page": { error: "HTTP 404" }, "https://content": { body: "fields" } }))).toEqual({ error: "HTTP 404" });
    expect(await readSource(source, get({ "https://page": { body: "x" }, "https://content": { error: "HTTP 500" } }))).toEqual({ error: "HTTP 500 (content file)" });
    expect(await readSource({ title: "Page", url: "https://page", hash: "" }, get({ "https://page": { body: "<article>Hi</article>" } }))).toEqual({ hash: fingerprint("<article>Hi</article>") });
  });

  it("counts every byte of a file that is not a page", () => {
    expect(rawFingerprint("label:'Room <b>booking</b>'")).not.toBe(rawFingerprint("label:'Room <i>booking</i>'"));
    expect(rawFingerprint("a")).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("inBatches", () => {
  it("keeps the order and never runs more than the batch size at once", async () => {
    let running = 0;
    let most = 0;
    const out = await inBatches([1, 2, 3, 4, 5, 6, 7], 3, async (n: number) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, 5));
      running -= 1;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
    expect(most).toBe(3);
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
