import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 3100);
const runningServer = process.env.E2E_BASE_URL;

/**
 * Each screen size gets its own server, and so its own demo database: on a shared one, the
 * cards that the first size reviews are missing for the second.
 */
const projects = [
  { name: "mobile", device: devices["Pixel 7"], port },
  { name: "desktop", device: devices["Desktop Chrome"], port: port + 1 },
  // An account as it is right after sign-up, for its own tests only. A running server has no such account.
  { name: "new-learner", device: devices["Pixel 7"], port: port + 2, demoLearner: "new", testMatch: "new-learner.spec.ts" },
]
  .filter((project) => !(runningServer && project.demoLearner))
  .map((project) => ({ ...project, baseURL: runningServer ?? `http://localhost:${project.port}` }));

/**
 * Browser tests run against a production build in Local Demo Mode: no DATABASE_URL and
 * no GEMINI_API_KEY, so the app uses its in-process PGlite database, a seeded learner and
 * the AI fallbacks. Nothing here can touch the real database or spend AI requests.
 *
 * Run `pnpm build` first, then `pnpm test:e2e`. Set E2E_BASE_URL to test a running server.
 */
export default defineConfig({
  testDir: "./e2e",
  // The sizes run side by side, unless they share a running server. Within one, tests run in
  // order (one worker per project) and see each other's writes.
  workers: runningServer ? 1 : projects.length,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {},
  },
  projects: projects.map(({ name, device, baseURL, testMatch }) => ({
    name,
    ...(testMatch ? { testMatch } : { testIgnore: "new-learner.spec.ts" }),
    workers: 1,
    use: { ...device, baseURL },
  })),
  webServer: runningServer
    ? undefined
    : projects.map((project) => ({
        command: `pnpm start --port ${project.port}`,
        url: project.baseURL,
        // Always start our own Demo Mode server, so a run never writes into another process.
        reuseExistingServer: false,
        timeout: 60_000,
        // Demo Mode: never pass real credentials to the test server.
        env: { DEMO_LEARNER: project.demoLearner ?? "", DATABASE_URL: "", GEMINI_API_KEY: "", NEXT_TELEMETRY_DISABLED: "1" },
      })),
});
