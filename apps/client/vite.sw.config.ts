import { defineConfig } from "vite";

/** Builds `src/service-worker.ts` as a classic script at `dist/service-worker.js` (no hash, root scope). */
export default defineConfig({
  define: {
    __CACHE_VERSION__: JSON.stringify(Date.now().toString(36)),
  },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    copyPublicDir: false,
    lib: {
      entry: "src/service-worker.ts",
      formats: ["iife"],
      name: "ncfServiceWorker",
      fileName: () => "service-worker.js",
    },
  },
});
