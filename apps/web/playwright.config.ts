import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.WEBAUTHN_E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? [["dot"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    ...devices["Desktop Chrome"],
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "pnpm exec next start -p 3000",
    cwd: ".",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      NODE_ENV: "test",
      NEXTAUTH_URL: baseURL,
      DZ23_WEBAUTHN_ORIGIN: baseURL,
      DZ23_WEBAUTHN_RP_ID: "localhost",
      DZ23_WEBAUTHN_LOCAL_SIMULATOR: "true",
      DZ23_DISABLE_STARTUP_JOBS: "true",
      SKIP_ENV_VALIDATION: "true",
    },
  },
});
