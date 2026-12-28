import { defineConfig } from "vitest/config";

const env = { LOG_LEVEL: "warn" };
const browserTests = "src/**/*.browser.test.ts";
const conditions = ["browser", "module", "import", "default"];

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", include: ["src/**/*.test.ts"], exclude: [browserTests], env } },
      // The `#…` imports resolve to their browser twins, as in a Vite build.
      { resolve: { conditions }, ssr: { resolve: { conditions } }, test: { name: "browser-modules", include: [browserTests], env } },
    ],
  },
});
