import { defineConfig } from "vitest/config";

export default defineConfig({
  define: {
    __CACHE_VERSION__: JSON.stringify("test"),
    __SHELL_ASSETS__: "[]",
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "happy-dom",
    setupFiles: ["src/test-setup.ts"],
    // Room for the 5 s DOM waits in test-setup.ts; a hung test still fails.
    testTimeout: 20_000,
  },
});
