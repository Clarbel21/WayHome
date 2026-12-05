import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testMatch: /story-(presentation|companion|theatre|watch)\.spec\.ts/,
  workers: 2,
  use: { ...base.use, baseURL: "http://127.0.0.1:5175" },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5175 --strictPort",
    url: "http://127.0.0.1:5175",
    reuseExistingServer: true,
  },
});
