/** Parses a pasted or uploaded team sheet (CSV, TSV or semicolon separated) into roster rows. */
import { SIZES, type Size } from "./catalogue";
import { ROSTER_MAX, type RosterRow } from "./schema";

const SIZE_ALIASES: Record<string, Size> = { SMALL: "S", MEDIUM: "M", LARGE: "L", "X-LARGE": "XL", "2XL": "XXL", "XX-LARGE": "XXL" };

function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

export interface RosterParse { rows: RosterRow[]; skipped: number; error?: string }

const HEADERS: Record<"name" | "number" | "size" | "qty", string[]> = { name: ["name"], number: ["number", "no", "no.", "#"], size: ["size"], qty: ["qty", "quantity"] };
export const ROSTER_FORMAT = "The first row must be the column headings: name, number, size, qty (number and qty are optional).";

/**
 * Deliberately strict, so a sheet is never half-understood: the first row must be a heading row made
 * only of the headings above, in any order. A sheet with any other heading, or none, is refused with a
 * message rather than guessed at. Rows without a recognisable size, and rows beyond the room left, are
 * skipped and counted.
 */
export function parseRoster(text: string, oneSize = false, room = ROSTER_MAX): RosterParse {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], skipped: 0 };
  const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const first = splitLine(lines[0], sep).map((c) => c.toLowerCase());
  const at = (k: keyof typeof HEADERS) => first.findIndex((c) => HEADERS[k].includes(c));
  const col = { name: at("name"), number: at("number"), size: at("size"), qty: at("qty") };
  const refuse = (why: string): RosterParse => ({ rows: [], skipped: 0, error: `${why} ${ROSTER_FORMAT}` });
  const unknown = first.find((c) => c && !Object.values(HEADERS).flat().includes(c));
  if (unknown !== undefined) return refuse(`"${unknown.slice(0, 30)}" is not a heading this import reads.`);
  if (col.name < 0) return refuse('There is no "name" column.');
  if (!oneSize && col.size < 0) return refuse('There is no "size" column.');
  const rows: RosterRow[] = [];
  let skipped = 0;
  for (const line of lines.slice(1)) {
    const cells = splitLine(line, sep);
    const raw = (cells[col.size] ?? "").toUpperCase().replace(/\s+/g, "");
    const size = oneSize ? "M" : (SIZES as readonly string[]).includes(raw) ? (raw as Size) : SIZE_ALIASES[raw];
    if (!size || rows.length >= room) { skipped++; continue; }
    const qty = Math.min(50, Math.max(1, Math.floor(Number(cells[col.qty]) || 1)));
    rows.push({ name: (cells[col.name] ?? "").slice(0, 24), number: (cells[col.number] ?? "").replace(/[^0-9A-Za-z]/g, "").slice(0, 4), size, qty });
  }
  return { rows, skipped };
}
