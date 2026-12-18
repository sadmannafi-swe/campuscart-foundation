import { defineConfig, devices } from "@playwright/test";
import { API_PORT, BASE, DATABASE_URL, apiEnv, assertLocalDatabase } from "./env";

// Browser tests of the main flows: the built site (vite preview) and the real Express API
// on a throwaway local database. Run `npm run build` first, then `npm run e2e`.
assertLocalDatabase(DATABASE_URL);

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.e2e\.ts$/,
  // The flows build on each other (the buyer's order is what the seller handles).
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env["CI"] ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./global-setup.ts",
  use: {
    baseURL: BASE,
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npx tsx server/dev.ts",
      cwd: "..",
      url: `http://localhost:${API_PORT}/api/health`,
      env: apiEnv,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: "npx vite preview --port 4173 --strictPort",
      env: { VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" },
      stdout: "ignore",
      cwd: "..",
      url: BASE,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
