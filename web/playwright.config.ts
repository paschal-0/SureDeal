import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT || 3100);
const baseURL = process.env.E2E_BASE_URL || `http://localhost:${PORT}`;
const defaultDatabaseUrl =
  "postgresql://postgres:postgres@127.0.0.1:5432/suredeal?schema=public";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `npm run build && npx next start --port ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 600000,
    env: {
      ...process.env,
      NEXTAUTH_URL: baseURL,
      AUTH_TRUST_HOST: "true",
      NEXTAUTH_SECRET:
        process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || "e2e-secret",
      AUTH_SECRET:
        process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || "e2e-secret",
      DATABASE_URL: process.env.DATABASE_URL || defaultDatabaseUrl,
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
