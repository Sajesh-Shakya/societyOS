// Checks whether the Union pages Society OS's rules were read from have changed.
//   node scripts/check-sources.mjs           compare each page with docs/union-sources.json; exit 1 on any change
//   node scripts/check-sources.mjs --write   record the pages as they are now
// It only ever fetches the fixed list of URLs in docs/union-sources.json, which a unit test keeps
// equal to the sources cited in src/domain/processes.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const FILE = new URL("../docs/union-sources.json", import.meta.url);
const ALLOWED_HOSTS = new Set([
  "imperialcollegeunion.freshdesk.com",
  "eactivities.union.ic.ac.uk",
  "www.imperialcollegeunion.org",
  "www.cognitoforms.com",
]);

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

/** The readable text of a page: no scripts, styles, tags or run-together spacing. */
export function pageText(html) {
  // Freshdesk wraps the article itself in <article>; navigation and "related articles" around it change often.
  const article = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html);
  return (article ? article[1] : html)
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITIES[e])
    .replace(/\s+/g, " ")
    .trim();
}

/** A short fingerprint of a page's text. Two fetches of an unchanged page give the same one. */
export const fingerprint = (html) => createHash("sha256").update(pageText(html)).digest("hex").slice(0, 16);

/** What changed between the recorded sources and the pages as fetched now. */
export function compareSources(recorded, current) {
  const changed = [];
  const unreachable = [];
  for (const source of recorded) {
    const now = current.get(source.url);
    if (!now || now.error) unreachable.push({ ...source, error: now?.error ?? "not fetched" });
    else if (source.hash && now.hash !== source.hash) changed.push(source);
  }
  return { changed, unreachable };
}

async function fetchPage(url) {
  if (!ALLOWED_HOSTS.has(new URL(url).hostname)) return { error: "host not on the allowed list" };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(20_000),
        headers: { "user-agent": "SocietyOS-source-check (+https://github.com/Sajesh-Shakya/societyOS)", accept: "text/html" },
      });
      if (!res.ok) return { error: `HTTP ${res.status}` };
      if (!ALLOWED_HOSTS.has(new URL(res.url).hostname)) return { error: "redirected to another site" };
      return { hash: fingerprint(await res.text()) };
    } catch (error) {
      if (attempt === 1) return { error: error instanceof Error ? error.name : "fetch failed" };
    }
  }
  return { error: "fetch failed" };
}

async function main() {
  const write = process.argv.includes("--write");
  const data = JSON.parse(await readFile(FILE, "utf8"));
  const current = new Map();
  for (const source of data.sources) {
    current.set(source.url, await fetchPage(source.url));
    await new Promise((r) => setTimeout(r, 300));
  }
  if (write) {
    data.checkedOn = new Date().toISOString().slice(0, 10);
    data.sources = data.sources.map((s) => ({ title: s.title, url: s.url, hash: current.get(s.url)?.hash ?? s.hash ?? "" }));
    await writeFile(FILE, `${JSON.stringify(data, null, 2)}\n`);
    console.log(`Recorded ${data.sources.filter((s) => s.hash).length} of ${data.sources.length} pages.`);
    return;
  }
  const { changed, unreachable } = compareSources(data.sources, current);
  for (const s of changed) console.log(`CHANGED      ${s.title}\n             ${s.url}`);
  for (const s of unreachable) console.log(`UNREACHABLE  ${s.title} (${s.error})\n             ${s.url}`);
  console.log(`\n${data.sources.length} pages checked against ${data.checkedOn}: ${changed.length} changed, ${unreachable.length} unreachable.`);
  if (changed.length + unreachable.length > 0) {
    console.log("Re-read each page above, update the rule or process that cites it, then run: node scripts/check-sources.mjs --write");
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
