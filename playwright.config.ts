import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./browser",
  workers: 1,
  timeout: 45000,
  expect: { timeout: 9500 },
  use: {
    actionTimeout: 7500,
    baseURL: "http://127.0.0.1:4178",
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: ".venv/bin/python -B smoke.py",
    url: "http://127.0.0.1:4178/systems",
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 4000 },
  },
});
