import { availableParallelism } from "node:os";
import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 4321);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  workers: process.env.CI
    ? undefined
    : Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2))),
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: `bun run preview --ignore-lock --host 127.0.0.1 --port ${port}`,
    url: baseURL,
    env: { INTERLEAF_VERCEL_HEADERS: "1" },
    reuseExistingServer: !process.env.CI,
  },
});
