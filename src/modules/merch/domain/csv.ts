/** CSV output that is safe to open in Excel / Google Sheets. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Prefix cells a spreadsheet would run as a formula with an apostrophe, then quote where needed. */
export function escapeCsvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (typeof value !== "number" && FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n") + "\r\n";
}
