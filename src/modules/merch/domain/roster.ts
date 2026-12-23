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

export interface RosterParse { rows: RosterRow[]; skipped: number }

/**
 * Columns are matched by header (name, number, size, qty) when the first line has one, otherwise taken
 * in that order. Rows without a recognisable size, and rows beyond the room left on the sheet, are skipped and counted.
 */
export function parseRoster(text: string, oneSize = false, room = ROSTER_MAX): RosterParse {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], skipped: 0 };
  const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const first = splitLine(lines[0], sep).map((c) => c.toLowerCase());
  const find = (re: RegExp) => first.findIndex((c) => re.test(c));
  const NAME = /name|\bplayer\b|\bmember\b/, NUMBER = /\b(numbers?|no|num)\b|#/, SIZE = /\bsizes?\b/, QTY = /\b(qty|quantity|quantities|pcs)\b/;
  // A header row names its columns and holds no data: no digits and no size value. So "Ali,#7,Small" is a person.
  const isData = first.some((c) => /\d/.test(c) || (SIZES as readonly string[]).includes(c.toUpperCase()) || c.toUpperCase().replace(/\s+/g, "") in SIZE_ALIASES);
  const hasHeader = !isData && (find(NAME) >= 0 || find(SIZE) >= 0 || find(NUMBER) >= 0);
  const col = hasHeader
    ? { name: find(NAME), number: find(NUMBER), size: find(SIZE), qty: find(QTY) }
    : { name: 0, number: 1, size: 2, qty: 3 };
  const rows: RosterRow[] = [];
  let skipped = 0;
  for (const line of lines.slice(hasHeader ? 1 : 0)) {
    const cells = splitLine(line, sep);
    const raw = (cells[col.size] ?? "").toUpperCase().replace(/\s+/g, "");
    const size = oneSize ? "M" : (SIZES as readonly string[]).includes(raw) ? (raw as Size) : SIZE_ALIASES[raw];
    if (!size || rows.length >= room) { skipped++; continue; }
    const qty = Math.min(50, Math.max(1, Math.floor(Number(cells[col.qty]) || 1)));
    rows.push({ name: (cells[col.name] ?? "").slice(0, 24), number: (cells[col.number] ?? "").replace(/[^0-9A-Za-z]/g, "").slice(0, 4), size, qty });
  }
  return { rows, skipped };
}
