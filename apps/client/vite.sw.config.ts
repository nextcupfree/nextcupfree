import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { shellAssets } from "./src/sw/cache.ts";

/** The app is built first (`pnpm build`); without its files the service worker would save an app that cannot start. */
const assets = shellAssets(readdirSync(fileURLToPath(new URL("dist/assets", import.meta.url))));
if (!assets.some((file) => file.endsWith(".js"))) throw new Error("dist/assets has no scripts: run `vite build` first");

/** Builds `src/service-worker.ts` as a classic script at `dist/service-worker.js` (no hash, root scope). */
export default defineConfig({
  define: {
    __CACHE_VERSION__: JSON.stringify(Date.now().toString(36)),
    __SHELL_ASSETS__: JSON.stringify(assets),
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
