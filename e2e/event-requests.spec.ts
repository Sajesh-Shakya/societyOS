import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

async function buildPlan(page: Page, preset: RegExp) {
  await page.getByRole("button", { name: preset }).first().click();
  await expect(page.getByLabel("Event description")).not.toHaveValue("");
  await page.getByRole("button", { name: "Find my deadlines" }).click();
  await expect(page.getByRole("heading", { name: "Check what we found" })).toBeFocused();
  const confirm = page.getByRole("checkbox", { name: /are correct/ });
  if (await confirm.isVisible()) await confirm.check();
  await page.getByRole("button", { name: "Build my plan" }).click();
  await expect(page).toHaveURL(/\/plan\/[\w-]+$/);
}

test("an Imperial plan lists the union requests it needs and links each to its guide", async ({ page }) => {
  await page.goto("/sandbox");
  await buildPlan(page, /Needs approvals/);

  // The list stays folded until asked for, so the deadlines keep the page.
  await page.getByRole("button", { name: /Union requests for this event/ }).click();
  const needed = page.getByRole("list", { name: "This event needs" });
  const proposal = needed.getByRole("link", { name: "Activity proposal and risk assessment" });
  await expect(proposal).toHaveAttribute("href", "/processes/imperial.activity-proposal");
  // Each needed request says which confirmed fact triggered it.
  for (const item of await needed.getByRole("listitem").all()) await expect(item.locator("p")).toContainText(/\S+ · \S+/);

  const optional = page.getByRole("list", { name: "Check whether it also involves" });
  await expect(optional.getByRole("link", { name: "Food and allergens" })).toBeVisible();
  await expect(optional.getByText("Travelling by Union minibus?")).toBeVisible();
  // A public plan cannot track anything: that needs a society.
  await expect(page.getByRole("button", { name: /^Track / })).toHaveCount(0);
  await expect(page.getByText("SocOS does not submit any of these.")).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await page.screenshot({ path: `e2e/.screenshots/${test.info().project.name}-plan-requests.png`, fullPage: true });

  await proposal.click();
  await expect(page).toHaveURL(/\/processes\/imperial\.activity-proposal$/);
});

test("an Exeter plan shows no Imperial requests", async ({ page }) => {
  await page.goto("/sandbox");
  await page.getByRole("radio", { name: /Exeter/ }).check();
  await buildPlan(page, /Needs approvals/);
  await expect(page.getByRole("heading", { name: "Deadlines and submissions" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Union requests for this event/ })).toHaveCount(0);
});
