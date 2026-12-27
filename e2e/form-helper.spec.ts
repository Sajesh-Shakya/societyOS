import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// The browser form helper (extension/) against a page laid out the ways union forms are.
// The page is a file in this repository: no union site is touched.
const dir = path.join(__dirname, "..");
const fixture = readFileSync(path.join(dir, "e2e/fixtures/union-form.html"), "utf8");

type Report = { filled: string[]; left: Array<{ label: string; why: string }> };
type Field = { label: string; kind: string; value: string | string[] };

async function fill(page: Page, fields: Field[]): Promise<Report> {
  await page.addScriptTag({ path: path.join(dir, "extension/fill.js") });
  return page.evaluate((f) => (globalThis as unknown as { societyOsFill: (p: unknown) => Promise<Report> }).societyOsFill({ societyOs: 1, title: "Test", fields: f }), fields);
}

const PACK: Field[] = [
  { label: "Activity Title", kind: "text", value: "Winter social" },
  { label: "Activity Description", kind: "longtext", value: "Quiz night\nwith pizza" },
  { label: "Number of attendees", kind: "number", value: "40" },
  { label: "Start Date", kind: "date", value: "2027-02-10" },
  { label: "End Date", kind: "date", value: "2027-02-11" },
  { label: "Building", kind: "choice", value: "Union Building" },
  { label: "Booking type", kind: "choice", value: "Repeat weekly" },
  { label: "Repeat for", kind: "choice", value: "Three weeks" },
  { label: "What methods will you use?", kind: "multi", value: ["Card payments", "Charity Cash Bucket(s)"] },
  { label: "I agree to the terms", kind: "confirm", value: "Agree" },
];

test.beforeEach(async ({ page }) => {
  await page.setContent(fixture);
});

test("types each answer into the one box that carries its question", async ({ page }) => {
  const report = await fill(page, PACK);
  expect(report.left).toEqual([]);
  expect(report.filled.sort()).toEqual(PACK.map((f) => f.label).sort());
  await expect(page.locator("#t")).toHaveValue("Winter social");
  await expect(page.locator("textarea")).toHaveValue("Quiz night\nwith pizza");
  await expect(page.locator("input[type=number]")).toHaveValue("40");
  await expect(page.getByPlaceholder("dd/mm/yyyy")).toHaveValue("10/02/2027");
  await expect(page.locator("input[type=date]")).toHaveValue("2027-02-11");
  await expect(page.locator("select").first()).toHaveValue("2");
  await expect(page.getByLabel("Repeat weekly")).toBeChecked();
  // The question the choice above opened is filled on the second pass.
  await expect(page.locator("#w")).toHaveValue("Three weeks");
  await expect(page.getByLabel("Card payments")).toBeChecked();
  await expect(page.getByLabel("Cash", { exact: true })).not.toBeChecked();
  await expect(page.getByLabel("Charity Cash Bucket(s)")).toBeChecked();
  await expect(page.locator("#agree")).toBeChecked();
  // The page's own listeners heard the typing, as they would from a person.
  expect(await page.evaluate(() => (window as unknown as { changes: number }).changes)).toBe(1);
  await expect(page.locator("[data-society-os-filled]")).toHaveCount(11);
});

test("never submits, presses a button, follows a link, or touches a password, file or locked box", async ({ page }) => {
  const report = await fill(page, [
    ...PACK,
    { label: "Submit", kind: "text", value: "yes" },
    { label: "Save and leave", kind: "text", value: "yes" },
    { label: "Password", kind: "text", value: "hunter2" },
    { label: "Budget file", kind: "text", value: "budget.pdf" },
    { label: "Club name", kind: "text", value: "Go" },
  ]);
  expect(await page.evaluate(() => { const w = window as unknown as { submitted: number; clicked: number }; return [w.submitted, w.clicked]; })).toEqual([0, 0]);
  expect(page.url()).not.toContain("#left");
  await expect(page.locator("#pw")).toHaveValue("");
  await expect(page.locator("#ro")).toHaveValue("Chess");
  expect(report.left.map((l) => [l.label, l.why])).toEqual([
    ["Club name", "the form has its own picker here"], ["Submit", "not on this page"], ["Save and leave", "not on this page"], ["Password", "not on this page"], ["Budget file", "not on this page"],
  ]);
});

test("leaves an answer for the member rather than guessing", async ({ page }) => {
  const report = await fill(page, [
    { label: "Notes", kind: "text", value: "Two boxes share this name" },
    { label: "Contact email", kind: "text", value: "new@society.example" },
    { label: "Short code", kind: "text", value: "TOOLONG" },
    { label: "Building", kind: "choice", value: "Blackett" },
    { label: "Booking type", kind: "choice", value: "Fortnightly" },
    { label: "Number of attendees", kind: "number", value: "about forty" },
    { label: "I agree to the terms", kind: "confirm", value: "No" },
    { label: "Activity", kind: "text", value: "Only part of a name" },
    { label: "Treasurer", kind: "text", value: "Sam" },
    { label: "Approved by", kind: "choice", value: "Approved" },
  ]);
  expect(report.filled).toEqual([]);
  expect(Object.fromEntries(report.left.map((l) => [l.label, l.why]))).toEqual({
    Notes: "2 boxes on this page have this name",
    "Contact email": "the form already has a different answer here",
    Treasurer: "not on this page",
    "Approved by": "not on this page",
    "Short code": "the form allows 4 characters here",
    Building: "the form does not offer this option",
    "Booking type": "the form does not offer this option",
    "Number of attendees": "the form wants a number here",
    "I agree to the terms": "the pack does not say yes",
    Activity: "not on this page",
  });
  await expect(page.locator("#n1")).toHaveValue("");
  await expect(page.locator("#kept")).toHaveValue("already@here.example");
  await expect(page.locator("#agree")).not.toBeChecked();
  await expect(page.locator("#locked")).toHaveValue("");
  await expect(page.locator("[data-society-os-filled]")).toHaveCount(0);
});

test("keeps a choice already made on the form, and types nothing after it", async ({ page }) => {
  const taken = "the form already has a different answer here";
  for (const item of [
    { label: "Who is it for?", kind: "choice", value: "Anyone" },
    { label: "Term", kind: "choice", value: "Spring" },
    { label: "What do you need?", kind: "multi", value: ["Chairs"] },
  ]) {
    const report = await fill(page, [
      { label: "Floor", kind: "choice", value: "Ground" },
      item,
      { label: "Activity Title", kind: "text", value: "Winter social" },
    ]);
    expect(report.filled).toEqual(["Floor"]);
    expect(report.left.map((l) => l.why).slice(-2)).toEqual([taken, "left because an earlier choice on the form is different"]);
  }
  const greyed = await fill(page, [{ label: "Floor", kind: "choice", value: "Roof" }]);
  expect(greyed).toEqual({ filled: [], left: [{ label: "Floor", why: "the form does not offer this option" }] });
  const kept = await fill(page, [{ label: "Wing", kind: "choice", value: "North" }]);
  expect(kept.left).toEqual([{ label: "Wing", why: taken }]);
  await expect(page.locator("#wing")).toHaveValue("s");
  // A greyed-out "Choose…" line is not an answer.
  await expect(page.locator("#floor")).toHaveValue("1");
  await expect(page.locator("[name=who][value=m]")).toBeChecked();
  await expect(page.locator("#term")).toHaveValue("a");
  await expect(page.locator("[name=need]").nth(1)).not.toBeChecked();
  await expect(page.locator("#t")).toHaveValue("");
});

test("refuses pasted text that is not a pack", async ({ page }) => {
  await page.addScriptTag({ path: path.join(dir, "extension/pack.js") });
  const read = (text: string) => page.evaluate((t) => (globalThis as unknown as { societyOsReadPack: (s: string) => { pack?: { fields: unknown[] }; error?: string } }).societyOsReadPack(t), text);
  expect((await read("hello")).error).toContain("not a Society OS pack");
  expect((await read('{"fields":[{"label":"A","kind":"text","value":"b"}]}')).error).toContain("not a Society OS pack");
  expect((await read('{"societyOs":1,"fields":[{"label":"A","kind":"script","value":"b"}]}')).error).toContain("damaged");
  expect((await read('{"societyOs":1,"fields":[{"label":"A","kind":"text","value":{"x":1}}]}')).error).toContain("damaged");
  expect((await read('{"societyOs":1,"fields":[{"label":"A","kind":"text","value":["b","c"]}]}')).error).toContain("damaged");
  expect((await read('{"societyOs":1,"title":"T","fields":[{"label":"A","kind":"multi","value":["b","c"],"extra":1}]}')).pack).toEqual({ societyOs: 1, title: "T", fields: [{ label: "A", kind: "multi", value: ["b", "c"] }] });
});
