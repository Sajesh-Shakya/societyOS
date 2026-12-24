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

const pack = (page: Page) => page.getByRole("region", { name: "Your pack" });
const standing = (page: Page) => pack(page).getByRole("status");

test("a process page leads to its form, which starts with everything missing", async ({ page }) => {
  await page.goto("/processes/imperial.room-booking");
  await page.getByRole("region", { name: "Prepare the form" }).getByRole("link", { name: "Room Booking" }).click();
  await expect(page).toHaveURL(/\/forms\/imperial\.caf\.room-booking$/);
  await expect(page.getByRole("heading", { level: 1, name: "Room Booking" })).toBeVisible();
  await expect(standing(page)).toContainText("9 required answers missing.");
  await expect(page.getByText('choose "Room Booking"')).toBeVisible();
  await expect(pack(page).getByRole("link", { name: "Open the union's form" })).toHaveAttribute("href", "https://www.cognitoforms.com/ICUActivities/COMMITTEEADMINFORM202627");
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await shot(page, "form-room-booking-empty");
});

test("a room booking becomes ready, and a start date too soon is caught", async ({ page }) => {
  await page.goto("/forms/imperial.caf.room-booking");
  await page.getByLabel("Activity Title").fill("Spring grading");
  await page.getByLabel("Activity Description").fill("Belt grading for members");
  await page.getByLabel("Number of attendees").fill("30");
  await page.getByLabel("Which room would you like to book?").fill("Union Gym");
  await expect(page.getByLabel("Repeat for...")).toHaveCount(0);
  await page.getByLabel("Booking type").selectOption("Repeat weekly");
  await expect(page.getByLabel("Repeat for...")).toBeVisible();
  await page.getByLabel("Booking type").selectOption("Single");
  await expect(page.getByLabel("Repeat for...")).toHaveCount(0);
  await page.getByLabel("Start Time").fill("18:00");
  await page.getByLabel("End Time").fill("20:00");
  await page.getByLabel("Agree").check();

  // Tomorrow can never be 5 working days away.
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Start Date").fill(tomorrow);
  await expect(standing(page)).toContainText("0 required answers missing, 1 to fix.");
  await expect(standing(page)).toContainText("at least 5 working days");
  await expect(page.getByLabel("Start Date")).toHaveAttribute("aria-invalid", "true");
  await expectAccessible(page);

  await page.getByLabel("Start Date").fill("2032-03-15");
  await expect(standing(page)).toContainText("Ready for a committee member to review and submit.");
  await expect(pack(page).getByText("Spring grading")).toBeVisible();
  await expect(pack(page).getByText("Not answered yet")).toHaveCount(0);
  await expect(page.getByText("Society OS does not submit anything.")).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await shot(page, "form-room-booking-ready");
});

test("personal details and files are never typed into Society OS", async ({ page }) => {
  await page.goto("/forms/imperial.caf.refund");
  await page.getByLabel("What type of refund are you requesting?").selectOption("Individual Refund");
  await expect(page.getByLabel("Student who requested refund")).toHaveCount(0);
  await expect(page.getByText("Type this on the union's form. Society OS does not keep personal details.")).toHaveCount(2);
  await expect(pack(page).getByText("Type this on the form")).toHaveCount(2);
  await expect(standing(page)).toContainText("2 personal details to type");

  await page.getByLabel("What type of refund are you requesting?").selectOption("Mass Refund (Select Individuals)");
  await expect(page.getByText("A file to attach on the union's form. Society OS does not hold it.")).toHaveCount(1);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);

  await page.getByLabel("Product cost").fill("25");
  await page.getByLabel("What type of refund are you requesting?").selectOption("Individual Refund");
  await page.getByLabel("How much are you refunding?").fill("30");
  await expect(standing(page)).toContainText("The refund cannot be more than the product cost.");
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await shot(page, "form-refund");
});

test("the funding form shows one fund at a time", async ({ page }) => {
  await page.goto("/forms/imperial.caf.funding");
  await expect(standing(page)).toContainText("1 required answer missing.");
  await page.getByLabel("Which funding application would you like to fill out?").selectOption("Trips Fund");
  await expect(page.getByLabel("What is the start date of your trip?")).toBeVisible();
  await expect(page.getByLabel("Is your application Minor, Moderate, or Major?")).toHaveCount(0);
  await page.getByLabel("Which funding application would you like to fill out?").selectOption("Harlington Fund");
  await expect(page.getByLabel("Is your application Minor, Moderate, or Major?")).toBeVisible();
  await expect(page.getByLabel("What is the start date of your trip?")).toHaveCount(0);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});

test("every form renders and an unknown one is a 404", async ({ page }) => {
  const slugs = ["constitution", "refund", "email", "vehicle-check", "space-access", "room-booking", "sponsorship", "funding", "fundraising", "storage", "co-opting", "report"];
  for (const slug of slugs) {
    await page.goto(`/forms/imperial.caf.${slug}`);
    await expect(page.getByRole("heading", { level: 2, name: "Your pack" }), slug).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
  }
  expect((await page.goto("/forms/imperial.caf.nope"))?.status()).toBe(404);
});
