import { expect, test, type Page } from "@playwright/test";

// caret: "initial" stops Playwright styling inputs, which React reports as a hydration mismatch on a page still hydrating.
const shot = (page: Page, name: string) => page.screenshot({ path: `e2e/.screenshots/merch-${test.info().project.name}-${name}.png`, fullPage: true, caret: "initial" });

/** Fails the test on any console.error or uncaught page error. */
function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

async function adminLogin(page: Page) {
  await page.goto("/merch/admin");
  if (await page.getByLabel("Admin passcode").isVisible().catch(() => false)) {
    await page.getByLabel("Admin passcode").fill("e2e-pass");
    await page.getByRole("button", { name: "Sign in" }).click();
  }
  await expect(page.getByRole("heading", { name: "Merch operations" })).toBeVisible();
}

test("customise a hoodie, save a version and export the tech pack", async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto("/merch");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await shot(page, "01-home");

  await page.goto("/merch/studio?style=hoodie");
  await page.getByLabel("Design name").fill("E2E Hockey Hoodie");
  await page.getByRole("button", { name: /Hoops/ }).click();
  await page.getByRole("tab", { name: "Colours" }).click();
  await page.getByRole("button", { name: /^Scarlet/ }).click();
  await expect(page.getByTestId("pantone")).toContainText("186 C");
  await page.getByRole("tab", { name: "Decoration" }).click();
  await page.getByRole("button", { name: "Full back" }).click();
  await page.getByRole("button", { name: "Add text" }).click();
  await page.getByLabel(/^Text/).fill("ICHC 27");
  await page.getByLabel("Method").selectOption("embroidery");
  await page.getByLabel("Personalisation").selectOption("name");
  await page.getByRole("button", { name: "Bottom", exact: true }).click();
  await page.getByRole("button", { name: "Nudge left 5 mm" }).click();
  await expect(page.getByTestId("deco-offset")).toContainText("Moved 5 mm left, 300 mm down");
  // A second text joins the first on the same placement, is edited on its own, and is removed without touching the first.
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(page.getByTestId("deco-list").getByRole("button")).toHaveCount(2);
  await page.getByLabel(/^Text/).fill("EST 1907");
  await page.getByRole("button", { name: "Rotate to 90 degrees" }).click();
  await expect(page.getByLabel(/^Rotation/)).toHaveValue("90");
  await page.getByTestId("deco-list").getByRole("button", { name: /ICHC 27/ }).click();
  await expect(page.getByLabel(/^Rotation/)).toHaveValue("0");
  await expect(page.getByLabel("Method")).toHaveValue("embroidery");
  await page.getByTestId("deco-list").getByRole("button", { name: /EST 1907/ }).click();
  await page.getByRole("button", { name: "Remove this text" }).click();
  await expect(page.getByTestId("deco-list").getByRole("button")).toHaveCount(1);
  await expect(page.getByLabel(/^Text/)).toHaveValue("ICHC 27");
  // Undo brings the removed text back, redo removes it again.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("deco-list").getByRole("button")).toHaveCount(2);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.getByTestId("deco-list").getByRole("button")).toHaveCount(1);
  await expect(page.getByLabel("Method").locator("option")).toHaveText(["Printed", "Embroidered"]);
  await expect(page.getByRole("button", { name: "Right chest" })).toBeVisible();
  await page.getByRole("tab", { name: "Team sheet" }).click();
  await expect(page.getByTestId("personalised-summary")).toContainText("name on full back");
  await page.getByTestId("roster-file").setInputFiles({ name: "team.csv", mimeType: "text/csv", buffer: Buffer.from("Name,Number,Size,Qty\nOKAFOR,7,M,2\nLindqvist,10,XL,1\nNo Size,3,,1\n") });
  await expect(page.getByTestId("roster-total")).toContainText("3 garments");
  await page.getByRole("button", { name: "Add person" }).click();
  await page.getByLabel("Name 3").fill("Reyes");
  await page.getByRole("tab", { name: "Size guide" }).click();
  await expect(page.getByTestId("uk-size-guide")).toContainText("38-40");
  await expect(page.getByTestId("uk-size-guide").locator("input")).toHaveCount(0);
  await expect(page.getByTestId("garment-measurements").locator("input")).toHaveCount(0);
  await page.waitForTimeout(800); // let the lazy 3D chunk settle before the screenshot
  await shot(page, "02-studio");

  await page.getByRole("button", { name: "Save & get share link" }).click();
  await expect(page.getByTestId("design-code")).toBeVisible();
  const slug = (await page.getByTestId("design-code").textContent())!.trim();
  expect(slug).toMatch(/^[a-z0-9]{6,24}$/);

  const pdf = await page.request.get(`/api/merch/designs/${slug}/techpack?v=1`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  const bytes = await pdf.body();
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  expect(bytes.length).toBeGreaterThan(5000);

  await page.goto(`/merch/d/${slug}/techpack?v=1`);
  await expect(page.getByRole("heading", { name: "Bill of materials" })).toBeVisible();
  await expect(page.getByText("256 x 80 mm").first()).toBeVisible();
  await expect(page.getByText(/EU REX system is not used/)).toBeVisible();
  await expect(page.getByText(/Hoops: cut-and-sew panels/)).toBeVisible();
  await expect(page.getByTestId("techpack-roster")).toContainText("Lindqvist");
  await expect(page.getByText(/Individual name per garment/)).toBeVisible();
  await shot(page, "03-techpack");

  await page.goto(`/merch/d/${slug}`);
  await expect(page.getByRole("link", { name: "Open in WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
  await shot(page, "04-share");
  expect(errors).toEqual([]);
});

test("group buy: mock checkout fills the MOQ, ledger updates, supplier milestones advance", async ({ page, browser }) => {
  const errors = watchConsole(page);
  const save = await page.request.post("/api/merch/designs", { data: { config: { schemaVersion: 2, styleId: "crewneck", variantId: null, name: "E2E Crew", colours: {}, fabric: { gsm: 0, composition: "x" }, trims: {}, decorations: [], sizeChart: {} } } });
  // The server rejects a config with an invalid GSM, so build a valid one from the studio defaults instead.
  expect(save.status()).toBe(400);
  await page.goto("/merch/studio?style=crewneck");
  await page.getByLabel("Design name").fill("E2E Crew");
  await page.getByRole("button", { name: "Save & get share link" }).click();
  const slug = (await page.getByTestId("design-code").textContent())!.trim();

  await adminLogin(page);
  const title = `E2E Crew ${test.info().project.name} ${Date.now()}`;
  const form = page.getByRole("form", { name: "New campaign" });
  if (!(await form.isVisible())) await page.getByText("New group-buy campaign").click();
  await form.getByLabel(/Design code/).fill(slug);
  await form.getByLabel("Campaign title").fill(title);
  await form.getByLabel("Society").fill("E2E Society");
  await form.getByLabel("Order deadline").fill(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
  await form.getByLabel(/^MOQ/).fill("20");
  await form.getByRole("button", { name: "Create campaign" }).click();
  await expect(page.getByText("Campaign created")).toBeVisible();
  const section = page.locator("section[data-campaign]").filter({ hasText: title });
  const campaignSlug = (await section.getAttribute("data-campaign"))!;

  // 4 buyers x 5 units through the public page + sandbox checkout = MOQ of 20.
  for (let i = 0; i < 4; i++) {
    await page.goto(`/merch/c/${campaignSlug}`);
    await page.waitForLoadState("networkidle"); // dev server: filling the form before hydration reports a mismatch
    await expect(page.getByTestId("moq-count")).toHaveText(`${i * 5} of 20 ordered`);
    await page.getByRole("button", { name: "L", exact: true }).click();
    await page.getByLabel("Your name").fill(`Buyer ${i}`);
    await page.getByLabel("Email", { exact: true }).fill(`buyer${i}@example.com`);
    await page.getByLabel("Quantity").selectOption("5");
    if (i === 0) await shot(page, "05-campaign");
    await page.getByRole("button", { name: /^Pay £160\.00/ }).click();
    await page.waitForURL(/\/pay\?/);
    await page.waitForLoadState("networkidle"); // dev server: wait for hydration before clicking
    await page.getByRole("button", { name: "Complete test payment" }).click();
    await expect(page.getByText("Payment received")).toBeVisible();
  }
  await expect(page.getByTestId("moq-count")).toHaveText("20 of 20 ordered");
  await expect(page.getByTestId("moq-status")).toContainText("Minimum reached");
  await expect(page.locator("body")).not.toContainText("buyer0@example.com");
  await shot(page, "06-campaign-moq-reached");

  // A tampered sandbox payment link is rejected.
  const bad = await page.request.post("/api/merch/mock-pay", { data: { orderId: "00000000-0000-4000-8000-000000000000", sig: "nope" } });
  expect(bad.status()).toBe(400);

  // Ledger: 20 x £32 = £640 gross, fees 20 charges... (4 charges of £160: 4 x (240 + 20) = £10.40).
  await adminLogin(page);
  const row = page.locator(`section[data-campaign="${campaignSlug}"]`);
  if (!(await row.getByTestId("ledger").isVisible())) await row.getByRole("button", { expanded: false }).first().click();
  await expect(row.getByTestId("ledger")).toContainText("£640.00");
  await expect(row.getByTestId("ledger")).toContainText("-£10.40");
  await row.getByRole("button", { name: "New supplier link" }).click();
  const supplierUrl = await row.getByTestId("supplier-url").inputValue();
  expect(supplierUrl).toMatch(/\/merch\/supplier\/[A-Za-z0-9_-]{43}$/);

  // Supplier (separate, logged-out browser context) quotes with no login.
  const ctx = await browser.newContext({ viewport: page.viewportSize()! });
  const sp = await ctx.newPage();
  const spErrors = watchConsole(sp);
  await sp.goto(supplierUrl);
  await sp.waitForLoadState("networkidle");
  await expect(sp.getByText("20 pcs paid so far")).toBeVisible();
  const quote = sp.getByRole("form", { name: "Quote" });
  await quote.getByLabel("Currency").selectOption("GBP");
  await quote.getByLabel("Unit price").fill("11.00");
  await quote.getByLabel("Sample fee").fill("40");
  await quote.getByLabel("Freight (total)").fill("60");
  await quote.getByLabel("Bulk lead time (days)").fill("25");
  await quote.getByRole("button", { name: "Send quote" }).click();
  await expect(sp.getByText("Quote sent to the buyer")).toBeVisible();
  await expect(sp.getByTestId("last-quote")).toContainText("£11.00 per piece");
  await expect(sp.getByText("unstamped GSP Form A")).toBeVisible();
  await shot(sp, "07-supplier-portal");
  expect((await sp.request.get(`/api/merch/campaigns/${campaignSlug}/sizes`)).status()).toBe(401);

  // Admin accepts: supplier cost £220 + £40 + £60 = £320, reserve 20% of (220 + 60) = £56, net = 640 - 10.40 - 320 - 56.
  await page.reload();
  if (!(await row.getByTestId("ledger").isVisible())) await row.getByRole("button", { expanded: false }).first().click();
  await row.getByRole("button", { name: "Accept" }).click();
  await expect(row.getByTestId("ledger")).toContainText("-£320.00");
  await expect(row.getByTestId("ledger")).toContainText("-£56.00");
  await expect(row.getByTestId("platform-cut")).toHaveText("Net £253.60");
  await expect(row.getByText("Deposit £160.00 · balance before dispatch £160.00")).toBeVisible();
  await shot(page, "08-admin-ledger");

  // Supplier milestones: sample in progress -> sample QC uploaded.
  await sp.reload();
  await sp.waitForLoadState("networkidle");
  await sp.getByRole("button", { name: "Mark as: Sample in progress" }).click();
  await expect(sp.getByText("Status updated: Sample in progress")).toBeVisible();
  const qc = sp.getByRole("form", { name: "QC media" });
  await qc.getByLabel("Link (https://)").fill("https://drive.example.com/sample-photos");
  await qc.getByRole("button", { name: "Add QC link" }).click();
  await expect(sp.getByText("QC link added")).toBeVisible();
  await sp.getByRole("button", { name: "Mark as: Sample QC uploaded" }).click();
  await expect(sp.locator('[aria-current="step"]')).toHaveText("Sample QC uploaded");
  // The supplier cannot mark the deposit as paid.
  await expect(sp.getByRole("button", { name: /Mark as: Bulk deposit/ })).toHaveCount(0);

  // Admin approves the sample and records the 50% deposit, which advances the pipeline.
  await page.reload();
  if (!(await row.getByTestId("ledger").isVisible())) await row.getByRole("button", { expanded: false }).first().click();
  await row.getByRole("button", { name: "Approve sample QC" }).click();
  await expect(row.getByText("SAMPLE QC APPROVED")).toBeVisible();
  await expect(row.getByText("Close orders first.")).toBeVisible();
  await row.getByRole("button", { name: "Close orders" }).click();
  await expect(page.getByText("Campaign closed")).toBeVisible();
  const payout = row.getByRole("form", { name: "Record payout" });
  await payout.getByLabel("Payment date").fill(new Date().toISOString().slice(0, 10));
  await payout.getByLabel("Transfer reference").fill("WISE-E2E-1");
  await payout.getByRole("button", { name: "Record deposit" }).click();
  await expect(row.getByText(/deposit paid: £160\.00 via Wise/)).toBeVisible();
  await sp.reload();
  await expect(sp.locator('[aria-current="step"]')).toHaveText("Bulk deposit paid (50%)");

  await ctx.close();
  expect(errors).toEqual([]);
  expect(spErrors).toEqual([]);
});
