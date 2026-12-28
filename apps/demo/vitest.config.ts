import { defineConfig } from "vitest/config";

// The in-browser mock resolves its `#…` imports to the browser twins, as in the build.
const conditions = ["browser", "module", "import", "default"];

export default defineConfig({
  define: {
    __GUEST_APP_URL__: JSON.stringify("https://guest.test"),
  },
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "happy-dom",
    setupFiles: ["src/test-setup.ts"],
    testTimeout: 20_000,
  },
});
