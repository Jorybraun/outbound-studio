import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./browser",
  testMatch: "preview.spec.ts",
  workers: 1,
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:4180",
    viewport: { width: 1440, height: 900 },
    actionTimeout: 5500,
  },
  webServer: {
    command: "python3 -B preview_server.py 4180",
    url: "http://127.0.0.1:4180/preview.html",
    reuseExistingServer: false,
  },
});
