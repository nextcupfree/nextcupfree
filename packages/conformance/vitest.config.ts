import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/suites/**/*.test.ts"],
    // Suites share one server and reset it: never run them in parallel.
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
