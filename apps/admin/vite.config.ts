import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Mock server (or any protocol server) the dev server proxies `/api` and `/_dev` to. */
const apiTarget = process.env["MOCK_URL"] ?? "http://127.0.0.1:4010";

/**
 * Baseline Content Security Policy for production builds (docs/security.md); mirrors
 * apps/client without `worker-src` (no service worker). Dev builds skip it because Vite
 * injects inline scripts for hot reload. `data:` images: Vite inlines small asset pack SVGs.
 */
export const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

function cspMeta(): Plugin {
  return {
    name: "ncf-csp-meta",
    apply: "build",
    transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: contentSecurityPolicy }, injectTo: "head-prepend" }],
  };
}

/** Guest app origin for Register code QR links: `GUEST_APP_URL`, else production for builds and the local guest app in dev. */
export function guestAppUrl(command: "build" | "serve", env: NodeJS.ProcessEnv = process.env): string {
  const url = env["GUEST_APP_URL"] ?? (command === "build" ? "https://nextcupfree.com" : "http://localhost:5173");
  return url.replace(/\/+$/, "");
}

export default defineConfig(({ command }) => ({
  plugins: [react(), cspMeta()],
  define: {
    __GUEST_APP_URL__: JSON.stringify(guestAppUrl(command)),
  },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      "/api": apiTarget,
      "/_dev": apiTarget,
    },
  },
  preview: {
    port: 4174,
    proxy: {
      "/api": apiTarget,
      "/_dev": apiTarget,
    },
  },
}));
