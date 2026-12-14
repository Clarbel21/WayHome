import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "connected-production.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:8788",
    headless: true,
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
    },
  },
  webServer: [
    {
      command: "PORT=8788 npm start",
      url: "http://127.0.0.1:8788/api/health",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "node tests/fixtures/subpath-server.mjs",
      url: "http://127.0.0.1:8789/WayHome/",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
