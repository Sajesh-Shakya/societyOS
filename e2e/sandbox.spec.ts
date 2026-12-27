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

test("landing page leads to the sandbox", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await shot(page, "landing");
  await page.getByRole("link", { name: /try|sandbox|plan/i }).first().click();
  await expect(page).toHaveURL(/\/sandbox$/);
});

test("a preset becomes a plan with deadlines, budget and exports", async ({ page }) => {
  await page.goto("/sandbox");
  await page.getByRole("button", { name: /Needs approvals/ }).first().click();
  await expect(page.getByLabel("Event description")).not.toHaveValue("");
  await expectAccessible(page);
  await shot(page, "sandbox");
  await page.getByRole("button", { name: "Find my deadlines" }).click();

  await expect(page.getByRole("heading", { name: "Check what we found" })).toBeFocused();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await shot(page, "confirm");
  const confirm = page.getByRole("checkbox", { name: /are correct/ });
  if (await confirm.isVisible()) await confirm.check();
  await page.getByRole("button", { name: "Build my plan" }).click();

  await expect(page).toHaveURL(/\/plan\/[\w-]+$/);
  await expect(page.getByText(/rulebook \d{4}\.\d+/).first()).toBeVisible();
  await expect(page.getByText("Action required").first()).toBeVisible();
  await page.getByRole("tab", { name: "Exports" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /calendar/i }).first().click();
  expect((await download).suggestedFilename()).toMatch(/-deadlines\.ics$/);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await shot(page, "plan");
});

test("facts missing from the text must be confirmed before saving", async ({ page }) => {
  await page.goto("/sandbox");
  await page.getByLabel("Event description").fill("Board games social in the union bar for members.");
  await page.getByRole("button", { name: "Find my deadlines" }).click();
  await expect(page.getByRole("heading", { name: "Check what we found" })).toBeVisible();
  await page.getByRole("button", { name: "Build my plan" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ }).first()).toBeVisible();
  await expect(page).toHaveURL(/\/sandbox$/);
});

test("Exeter Athletic Union shows the confirm-with-the-AU notice", async ({ page }) => {
  await page.goto("/sandbox");
  await page.getByRole("radio", { name: /Exeter/ }).check();
  await page.getByRole("radio", { name: /Athletic Union/ }).check();
  await expect(page.getByText("Check with the Athletic Union.")).toBeVisible();
});

test("privacy and terms are reachable and an unknown plan is a 404", async ({ page }) => {
  for (const path of ["/privacy", "/terms"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectAccessible(page);
  }
  const res = await page.goto("/plan/00000000-0000-4000-8000-000000000000");
  expect(res?.status()).toBe(404);
});
