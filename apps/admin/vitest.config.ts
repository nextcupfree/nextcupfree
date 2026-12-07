import { defineConfig } from "vitest/config";

export default defineConfig({
  define: {
    __GUEST_APP_URL__: JSON.stringify("https://guest.test"),
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "happy-dom",
    setupFiles: ["src/test-setup.ts"],
  },
});
