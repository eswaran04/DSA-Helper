import { defineConfig, devices } from "@playwright/test";

const PORT = 3123;
export const DB_PORT = 5544;
const GOOGLE_PORT = 3124;

export default defineConfig({
  testDir: "tests/e2e",
  // tracker.spec.ts owns the owner's plan, and accounts.spec.ts owns sign-ups and members, and the board files bring their own people. Each runs in order, side by side.
  workers: 4,
  fullyParallel: false,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: { ...devices["Desktop Chrome"], baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  webServer: {
    command: `npm run build && node tests/e2e/server.mjs ${PORT} ${DB_PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 3000 },
    env: {
      SESSION_SECRET: "e".repeat(40), CRON_SECRET: "c".repeat(40), APP_URL: `http://localhost:${PORT}`, OWNER_EMAIL: "Owner@example.com",
      GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", TEST_OIDC_ISSUER: `http://localhost:${GOOGLE_PORT}`,
    },
  },
});
