import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e/.results",
  fullyParallel: true,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    // The dev server, because production refuses to run without Supabase and plans fall back to memory here.
    command: `npm run dev -- -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
    // Blank Supabase values win over .env.local, so test plans stay in memory and never reach a real project.
    env: {
      MOCK_AI: "1",
      HASH_SECRET: "e2e-only-secret",
      NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${PORT}`,
      SUPABASE_URL: "",
      SUPABASE_SECRET_KEY: "",
      // Merch Studio: sandbox payments and the in-memory merch store.
      MOCK_PAYMENTS: "true",
      STRIPE_SECRET_KEY: "",
      MERCH_ADMIN_PASSCODE: "e2e-pass",
      MERCH_BASE_URL: `http://127.0.0.1:${PORT}`,
    },
  },
});
