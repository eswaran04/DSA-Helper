import { defineConfig, devices } from "@playwright/test";

const PORT = 3123;
export const DB_PORT = 5544;

export default defineConfig({
  testDir: "tests/e2e",
  // tracker.spec.ts owns the shared data and runs in order. The other files only read, so they run beside it.
  workers: 3,
  fullyParallel: false,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  webServer: {
    command: `npm run build && node tests/e2e/server.mjs ${PORT} ${DB_PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
    env: { APP_PASSPHRASE: "e2e-passphrase", SESSION_SECRET: "e".repeat(40), CRON_SECRET: "c".repeat(40) },
  },
});
