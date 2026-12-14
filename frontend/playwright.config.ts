import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60000,
  expect: { timeout: 15000 },
  workers: 2,
  use: {
    baseURL: "http://localhost:3191",
    trace: "retain-on-failure",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  },
  webServer: {
    command: "npm run start -- -p 3191",
    url: "http://localhost:3191",
    reuseExistingServer: false,
    timeout: 60000,
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    {
      name: "webkit",
      use: { browserName: "webkit" },
      grep: /responsive player 390|search, playlist|failed import/,
    },
  ],
});
