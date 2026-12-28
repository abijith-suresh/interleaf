import { availableParallelism } from "node:os";
import { defineConfig, devices } from "@playwright/test";

// CI splits the suite over four jobs by test count, in the order of the projects below.
// WebKit tests take almost twice as long as Chromium ones, so an even split leaves the last
// job running long after the others. These weights give each job about the same time instead.
// Playwright does not document this variable. Without it the split is even again, only slower.
if (process.env.CI) process.env.PWTEST_SHARD_WEIGHTS ??= "184:118:123:103";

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
