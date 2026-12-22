import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${port}`;

/**
 * Browser tests run against a production build in Local Demo Mode: no DATABASE_URL and
 * no GEMINI_API_KEY, so the app uses its in-process PGlite database, a seeded learner and
 * the AI fallbacks. Nothing here can touch the real database or spend AI requests.
 *
 * Run `pnpm build` first, then `pnpm test:e2e`. Set E2E_BASE_URL to test a running server.
 */
export default defineConfig({
  testDir: "./e2e",
  // One server holds one demo database, so tests run in order and see each other's writes.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {},
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `pnpm start --port ${port}`,
        url: baseURL,
        // Always start our own Demo Mode server, so a run never writes into another process.
        reuseExistingServer: false,
        timeout: 60_000,
        // Demo Mode: never pass real credentials to the test server.
        env: { DATABASE_URL: "", GEMINI_API_KEY: "", NEXT_TELEMETRY_DISABLED: "1" },
      },
});
