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
export const ROSTER_FORMAT = "Use the column headings name, number, size, qty, or no heading row with the columns in that order.";

/**
 * Deliberately strict, so a sheet is never half-understood: the first line is a heading row only when it
 * has a cell reading exactly "name" or "size", and then columns are matched by exact heading. Otherwise
 * the columns are name, number, size, qty in that order. Anything else is refused with a message rather
 * than guessed at. Rows without a recognisable size, and rows beyond the room left, are skipped and counted.
 */
export function parseRoster(text: string, oneSize = false, room = ROSTER_MAX): RosterParse {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], skipped: 0 };
  const sep = lines[0].includes("\t") ? "\t" : lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const first = splitLine(lines[0], sep).map((c) => c.toLowerCase());
  const at = (k: keyof typeof HEADERS) => first.findIndex((c) => HEADERS[k].includes(c));
  const sizeOf = (cell = "") => {
    const raw = cell.toUpperCase().replace(/\s+/g, "");
    return (SIZES as readonly string[]).includes(raw) ? (raw as Size) : SIZE_ALIASES[raw];
  };
  const hasHeader = at("name") >= 0 || at("size") >= 0;
  const col = hasHeader ? { name: at("name"), number: at("number"), size: at("size"), qty: at("qty") } : { name: 0, number: 1, size: 2, qty: 3 };
  if (hasHeader && (col.name < 0 || (!oneSize && col.size < 0))) return { rows: [], skipped: 0, error: `The heading row has no "${col.name < 0 ? "name" : "size"}" column. ${ROSTER_FORMAT}` };
  if (!hasHeader && !oneSize && !sizeOf(splitLine(lines[0], sep)[2])) return { rows: [], skipped: 0, error: `The first row is neither a person with a size nor a recognised heading row. ${ROSTER_FORMAT}` };
  const rows: RosterRow[] = [];
  let skipped = 0;
  for (const line of lines.slice(hasHeader ? 1 : 0)) {
    const cells = splitLine(line, sep);
    const size = oneSize ? "M" : sizeOf(cells[col.size]);
    if (!size || rows.length >= room) { skipped++; continue; }
    const qty = Math.min(50, Math.max(1, Math.floor(Number(cells[col.qty]) || 1)));
    rows.push({ name: (cells[col.name] ?? "").slice(0, 24), number: (cells[col.number] ?? "").replace(/[^0-9A-Za-z]/g, "").slice(0, 4), size, qty });
  }
  return { rows, skipped };
}
