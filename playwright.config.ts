import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.MERCH_E2E_PORT ?? 3210);

/** Merch Studio E2E. Runs against a dev server with the in-memory store and sandbox payments: no keys needed. */
export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.e2e\.ts$/,
  outputDir: "./e2e/.results",
  timeout: 120_000,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop-1440", use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
    { name: "mobile-390", use: { browserName: "chromium", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/merch`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: { MOCK_PAYMENTS: "true", MERCH_ADMIN_PASSCODE: "e2e-pass", MERCH_BASE_URL: `http://localhost:${PORT}`, STRIPE_SECRET_KEY: "", SUPABASE_URL: "", SUPABASE_SECRET_KEY: "", SUPABASE_SERVICE_ROLE_KEY: "" },
  },
});
