import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("the committee year is reached from the processes page and lists the Union's dates", async ({ page }) => {
  await page.goto("/processes");
  await page.getByRole("link", { name: "The whole committee year, date by date" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /The committee year \d{4}\/\d{2}/ })).toBeVisible();

  const anyTime = page.getByRole("list", { name: "Every year, at any time" });
  await expect(anyTime.getByRole("link", { name: "Minibus drivers" })).toBeVisible();
  // A visitor is never told they missed something, and is never offered tracking.
  await expect(page.getByText("Date passed, nothing tracked")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Track this" })).toHaveCount(0);

  await expect(page.getByRole("heading", { name: "Handing over" })).toBeVisible();
  await expect(page.getByText("Pass on logins for the group email and social accounts.")).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await page.getByRole("link", { name: "Handover guide" }).click();
  await expect(page).toHaveURL(/\/processes\/imperial\.handover$/);
});
