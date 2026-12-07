import { defineConfig } from "vitest/config";

export default defineConfig({
  define: {
    __CACHE_VERSION__: JSON.stringify("test"),
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "happy-dom",
    setupFiles: ["src/test-setup.ts"],
  },
});
