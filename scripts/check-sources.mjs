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

// Freshdesk has no <article>: the title, its "Modified on" line and the article sit between these two
// markers, with the search box and navigation before them and the feedback form, related articles
// and footer after.
const FRESHDESK_START = "fw-page-title-wrapper";
const FRESHDESK_END = "fw-feedback";

/** The part of a page that holds the guidance itself, so a change to the menus around it is not a change. */
function articleHtml(html) {
  const article = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html);
  if (article) return article[1];
  const start = html.indexOf(FRESHDESK_START);
  if (start === -1) return html;
  const end = html.indexOf(FRESHDESK_END, start);
  return html.slice(html.indexOf(">", start) + 1, end === -1 ? undefined : html.lastIndexOf("<", end));
}

/** The readable text of a page: no scripts, styles, tags or run-together spacing. */
export function pageText(html) {
  return articleHtml(html)
    .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITIES[e])
    .replace(/\s+/g, " ")
    .trim();
}

/** A short fingerprint of a page's text. Two fetches of an unchanged page give the same one. */
export const fingerprint = (html) => createHash("sha256").update(pageText(html)).digest("hex").slice(0, 16);

/** The same for a file that is not a page, such as a form's definition: every byte counts. */
export const rawFingerprint = (body) => createHash("sha256").update(body).digest("hex").slice(0, 16);

/** Runs `job` over `items`, a few at a time, keeping the order of the results. */
export async function inBatches(items, size, job) {
  const results = [];
  for (let i = 0; i < items.length; i += size) results.push(...(await Promise.all(items.slice(i, i + size).map(job))));
  return results;
}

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

// 67 requests, 6 sources at a time, two tries of 15 seconds each: about 6 minutes even if every one stalls,
// so the report is always written before the weekly job's time limit.
const BATCH = 6;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;

async function fetchBody(url) {
  if (!ALLOWED_HOSTS.has(new URL(url).hostname)) return { error: "host not on the allowed list" };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      // Redirects are followed by hand so that every hop, not only the last, is on the allowed list.
      let at = url;
      let res;
      for (let hop = 0; ; hop += 1) {
        res = await fetch(at, {
          redirect: "manual",
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { "user-agent": "SocietyOS-source-check (+https://github.com/Sajesh-Shakya/societyOS)", accept: "text/html,*/*" },
        });
        const to = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
        if (!to) break;
        if (hop === MAX_REDIRECTS) return { error: "too many redirects" };
        const next = new URL(to, at);
        if (next.protocol !== "https:" || !ALLOWED_HOSTS.has(next.hostname)) return { error: "redirected to another site" };
        at = next.href;
      }
      if (!res.ok) return { error: `HTTP ${res.status}` };
      return { body: await res.text() };
    } catch (error) {
      if (attempt === 1) return { error: error instanceof Error ? error.name : "fetch failed" };
    }
  }
  return { error: "fetch failed" };
}

/**
 * Where a page is filled in by a script, `source.check` holds the file with its real content. That
 * file is fingerprinted, and the page people are sent to must still open.
 */
export async function readSource(source, get = fetchBody) {
  const page = await get(source.url);
  if (page.error) return { error: page.error };
  if (!source.check) return { hash: fingerprint(page.body) };
  const content = await get(source.check);
  return content.error ? { error: `${content.error} (content file)` } : { hash: rawFingerprint(content.body) };
}

async function main() {
  const write = process.argv.includes("--write");
  const data = JSON.parse(await readFile(FILE, "utf8"));
  const fetched = await inBatches(data.sources, BATCH, (source) => readSource(source));
  const current = new Map(data.sources.map((source, i) => [source.url, fetched[i]]));
  if (write) {
    data.checkedOn = new Date().toISOString().slice(0, 10);
    data.sources = data.sources.map((s) => ({ ...s, hash: current.get(s.url)?.hash ?? s.hash ?? "" }));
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
