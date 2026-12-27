import { availableParallelism } from "node:os";
import path from "node:path";
import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // biome-ignore lint/suspicious/noExplicitAny: solid() plugin type is complex
  plugins: [solid() as any],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    // Leave room for checks in other worktrees without raising small machines' defaults.
    maxWorkers: process.env.CI || availableParallelism() <= 4 ? undefined : 4,
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{js,ts,tsx}"],
  },
});
