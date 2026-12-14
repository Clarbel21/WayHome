import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "connected-phone.spec.ts",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:5176",
    headless: true,
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
    },
  },
  expect: { timeout: 10000 },
  webServer: [
    {
      command: "npm run dev -- --host 127.0.0.1 --port 5176 --strictPort",
      url: "http://127.0.0.1:5176",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "npm start",
      url: "http://127.0.0.1:8787/api/health",
      reuseExistingServer: !process.env.CI,
    },
  ],
  reporter: "list",
});
