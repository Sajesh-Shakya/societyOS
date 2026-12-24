import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `e2e/.screenshots/${test.info().project.name}-${name}.png`, fullPage: true });
}

test("the header leads to the catalogue of union processes", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /processes/i }).click();
  await expect(page).toHaveURL(/\/processes$/);
  await expect(page.getByRole("heading", { level: 1, name: "Union processes" })).toBeVisible();
  for (const area of ["Events and trips", "Money", "Committee and yearly admin"]) {
    await expect(page.getByRole("heading", { level: 2, name: area })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "Room booking", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sponsorship agreement" })).toBeVisible();
  await expect(page.getByText("A committee member always submits")).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await shot(page, "processes");
});

test("a process page shows steps, sources and a submit-by date", async ({ page }) => {
  await page.goto("/processes");
  await page.getByRole("link", { name: "Room booking", exact: true }).click();
  await expect(page).toHaveURL(/\/processes\/imperial\.room-booking$/);
  await expect(page.getByRole("heading", { level: 1, name: "Room booking" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Steps" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What gets it sent back" })).toBeVisible();
  await expect(page.getByText("Verified rule")).toBeVisible();

  const form = page.getByRole("link", { name: /Committee Admin Form/ }).first();
  await expect(form).toHaveAttribute("href", "https://www.cognitoforms.com/ICUActivities/COMMITTEEADMINFORM202627");
  await expect(form).toHaveAttribute("rel", /noopener/);
  for (const link of await page.getByRole("link", { name: /^Source:/ }).all()) {
    await expect(link).toHaveAttribute("href", /^https:\/\/(imperialcollegeunion\.freshdesk\.com|eactivities\.union\.ic\.ac\.uk|www\.cognitoforms\.com|www\.imperialcollegeunion\.org)\//);
  }

  // 5 working days before Monday 15 March 2032 is Monday 8 March 2032.
  await page.getByLabel("Date you need it for").fill("2032-03-15");
  await expect(page.getByRole("status").filter({ hasText: "Submit by" })).toContainText(/8 Mar\w* 2032/);
  await page.getByLabel("Date you need it for").fill("2020-03-16");
  await expect(page.getByRole("status").filter({ hasText: "Submit by" })).toContainText("That date has passed");
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await shot(page, "process-room-booking");

  // A proposal for 100 or more people needs 2 months, not the usual 3 weeks.
  await page.goto("/processes/imperial.activity-proposal");
  await page.getByLabel("Date you need it for").fill("2032-06-15");
  await expect(page.getByRole("status").filter({ hasText: "Submit by" })).toContainText(/25 May\w* 2032/);
  await page.getByLabel("Does a longer lead time apply?").selectOption({ label: "International travel, or 100 or more attendees (2 months)" });
  await expect(page.getByRole("status").filter({ hasText: "Submit by" })).toContainText(/15 Apr\w* 2032/);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});

test("a process without a lead time has no calculator, and an unknown one is a 404", async ({ page }) => {
  await page.goto("/processes/imperial.handover");
  await expect(page.getByRole("heading", { level: 1, name: "Handover" })).toBeVisible();
  await expect(page.getByLabel("Date you need it for")).toHaveCount(0);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  const missing = await page.goto("/processes/imperial.not-a-process");
  expect(missing?.status()).toBe(404);
});

test("every process page renders", async ({ page }) => {
  await page.goto("/processes");
  const hrefs = await page.locator('main a[href^="/processes/imperial."]').evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute("href")!))]);
  expect(hrefs.length).toBe(32);
  for (const href of hrefs) {
    const response = await page.request.get(href);
    expect(response.status(), href).toBe(200);
  }
});
