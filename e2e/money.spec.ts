import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("the money helper is reached from the processes page and picks the payment route", async ({ page }) => {
  await page.goto("/processes");
  await page.getByRole("link", { name: /Money helper/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Money helper" })).toBeVisible();
  const route = page.getByRole("region", { name: "How should we pay for it?" });
  const amount = page.getByLabel("Cost in pounds");

  await amount.fill("30");
  await expect(route.getByText("Expense claim", { exact: true })).toBeVisible();
  await expect(route.getByText("Only your own committee has to approve it.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What the claim needs" })).toBeVisible();
  await expect(page.getByText(/itemised till receipt/)).toBeVisible();

  await page.getByLabel("Number of receipts").fill("11");
  await expect(page.getByText(/at most 10 receipts/)).toBeVisible();
  await page.getByLabel("Paid in a currency other than pounds").check();
  await expect(page.getByText(/exchange rate actually charged/)).toBeVisible();

  await amount.fill("4.99");
  await expect(route.getByText("Too small to process")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What the claim needs" })).toHaveCount(0);

  // Between the two published limits the Union's guides disagree, and the page says so.
  await amount.fill("225");
  await expect(route.getByText(/confirm/i).first()).toBeVisible();

  await amount.fill("1200");
  await expect(route.getByRole("listitem").filter({ hasText: "Activities Team" })).toBeVisible();
  await expect(route.getByText(/allow up to 20 working days/)).toBeVisible();
  await expect(route.getByRole("link", { name: /^Steps for:/ })).toHaveAttribute("href", /\/processes\/imperial\./);

  await amount.fill("lots");
  await expect(route.getByText("Enter an amount in pounds, such as 180 or 249.99.")).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});

test("pay run, VAT and invoice chasing are worked out on the page", async ({ page }) => {
  await page.goto("/money");
  await page.waitForLoadState("networkidle"); // dev server: a date filled before hydration is reset
  // 6 January 2027 is a Wednesday.
  await page.getByLabel("Date the last approval comes through").fill("2027-01-06");
  const run = page.getByRole("region", { name: "When will it be paid?" });
  await expect(run.getByRole("status")).toContainText("Thursday, 7 January 2027");
  await expect(run.getByRole("status")).toContainText("Monday, 11 January 2027");
  await page.getByLabel("After 12:00 midday that day").check();
  await expect(run.getByRole("status")).toContainText("Thursday, 14 January 2027");

  await page.getByLabel("Amount before VAT, in pounds").fill("500");
  const vat = page.getByRole("region", { name: "What does the invoice come to?" });
  await expect(vat.getByRole("status")).toContainText("£600");
  await page.getByLabel("VAT code").selectOption("SN");
  await expect(vat.getByRole("status")).toContainText("£500");

  await page.getByLabel("Date the invoice was sent").fill("2020-01-01");
  await expect(page.getByRole("region", { name: "Has a customer not paid an invoice?" }).getByRole("status")).toContainText("Tell Union Finance");
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});
