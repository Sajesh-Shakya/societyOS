// Reads the field names of Imperial's Committee Admin Form, which a prefilled link has to use.
//   node scripts/caf-fields.mjs          rewrite src/domain/forms/imperial/caf-fields.json
//   node scripts/caf-fields.mjs --check  exit 1 when the form no longer matches that file
//
// The form is public and its definition is one script. It is fetched from the address recorded in
// docs/union-sources.json and read as text: nothing in it is ever run. Run this when the source
// monitor reports that the form changed, and each summer when the Union publishes the new year's form.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const SOURCES_FILE = new URL("../docs/union-sources.json", import.meta.url);
const OUT_FILE = new URL("../src/domain/forms/imperial/caf-fields.json", import.meta.url);
const HOST = "www.cognitoforms.com";

const KINDS = { String: "text", Number: "number", Boolean: "bool", "String[]": "list" };

/** The answerable fields of each section, as a tree, from the text of a Cognito form definition. */
export function readFields(source) {
  const lines = source.split("\n").map((l) => l.replace(/\r$/, ""));
  const root = /^ {2}'(Forms\.FormEntry\.[A-Za-z0-9]+\.[A-Za-z0-9]+)': \{$/;
  const types = new Map();
  let entry = null;
  let current = null;
  for (let n = 0; n < lines.length; n += 1) {
    const type = /^ {2}'([^']+)': \{$/.exec(lines[n]);
    if (type) {
      // The entry type is the first one that has sections of its own nested under its name.
      if (!entry && root.test(lines[n]) && lines.some((l) => l.startsWith(`  '${type[1]}.`))) entry = type[1];
      current = entry && (type[1] === entry || type[1].startsWith(`${entry}.`)) ? type[1] : null;
      if (current) types.set(current, []);
      continue;
    }
    const prop = current && /^ {4}(\w+): \{$/.exec(lines[n]);
    if (!prop) continue;
    const field = { name: prop[1], label: "", type: "", format: "", calculated: false };
    for (let k = n + 1; k < lines.length && !/^ {4}\},?$/.test(lines[k]); k += 1) {
      const label = /^ {6}label: (".*"),?$/.exec(lines[k]);
      if (label) field.label = JSON.parse(label[1]).trim();
      const kind = /^ {6}type: '?([^',]+)'?,?$/.exec(lines[k]);
      if (kind) field.type = kind[1];
      const format = /^ {6}format: "(.*)",?$/.exec(lines[k]);
      if (format) field.format = format[1];
      if (/^ {6}calculated: /.test(lines[k])) field.calculated = true;
      // The answers a choice accepts: a fixed list written out in the definition.
      const options = /^ {8}function: function\(\) \{ return (\[".*"\]); \}$/.exec(lines[k]);
      if (options && /^ {6}allowedValues: \{$/.test(lines.slice(n, k).reverse().find((l) => /^ {6}\S/.test(l)) ?? "")) field.options = JSON.parse(options[1]);
    }
    types.get(current).push(field);
  }
  if (!entry) throw new Error("No form entry type found: the definition's layout has changed.");

  const build = (typeName, seen) => {
    const fields = [];
    const sections = [];
    for (const f of types.get(typeName) ?? []) {
      if (f.calculated || !f.label || f.name === "Form" || f.name === "ParentSection" || /_[A-Z]\w*$/.test(f.name)) continue;
      if (f.type.startsWith(`${entry}.`) && types.has(f.type) && !f.type.includes(".Form.") && !seen.includes(f.type)) {
        sections.push({ name: f.name, label: f.label, ...build(f.type, [...seen, typeName]) });
      } else {
        const kind = f.type === "Date" ? (f.format === "t" ? "time" : "date") : KINDS[f.type];
        if (kind) fields.push({ name: f.name, label: f.label, kind, ...(f.options ? { options: f.options } : {}) });
      }
    }
    return { fields, sections };
  };
  return build(entry, []);
}

async function main() {
  const sources = JSON.parse(await readFile(SOURCES_FILE, "utf8"));
  const list = Array.isArray(sources) ? sources : (sources.sources ?? []);
  const form = list.find((s) => typeof s.check === "string" && s.check.includes("/svc/load-form/form-def/"));
  if (!form || new URL(form.check).hostname !== HOST || new URL(form.check).protocol !== "https:") throw new Error("docs/union-sources.json has no Committee Admin Form definition address.");
  const res = await fetch(form.check, { redirect: "error", signal: AbortSignal.timeout(30_000), headers: { "user-agent": "SocietyOS-source-check (+https://github.com/Sajesh-Shakya/societyOS)" } });
  if (!res.ok) throw new Error(`Form definition HTTP ${res.status}`);
  const next = `${JSON.stringify({ form: form.url, ...readFields(await res.text()) }, null, 1)}\n`;
  if (process.argv.includes("--check")) {
    const same = (await readFile(OUT_FILE, "utf8").catch(() => "")) === next;
    console.log(same ? "The form's field names match caf-fields.json." : "The form's field names have changed. Run: node scripts/caf-fields.mjs");
    process.exitCode = same ? 0 : 1;
    return;
  }
  await writeFile(OUT_FILE, next);
  console.log(`Wrote ${fileURLToPath(OUT_FILE)}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
