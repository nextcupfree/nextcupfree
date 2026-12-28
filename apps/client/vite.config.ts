import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { operator, operatorPlaceholders } from "./src/features/privacy/operator.ts";

/** Mock server (or any protocol server) the dev server proxies `/api` and `/_dev` to. */
const apiTarget = process.env["MOCK_URL"] ?? "http://127.0.0.1:4010";

/**
 * Baseline Content Security Policy for production builds (docs/security.md).
 * The reverse proxy may send a stricter header; dev builds skip it because
 * Vite injects inline scripts for hot reload. `data:` images: Vite inlines
 * small asset pack SVGs.
 */
export const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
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

/** Dev only: serve the service worker source at `/service-worker.js` (root scope, module worker). */
function devServiceWorker(): Plugin {
  return {
    name: "ncf-dev-service-worker",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === "/service-worker.js") req.url = "/src/service-worker.ts";
        next();
      });
    },
  };
}

/** Release builds (`REQUIRE_OPERATOR=1`) must not ship a privacy policy without operator details. */
function requireOperator(): Plugin {
  return {
    name: "ncf-require-operator",
    apply: "build",
    buildStart() {
      if (process.env["REQUIRE_OPERATOR"] !== "1") return;
      const missing = operatorPlaceholders(operator);
      if (missing.length > 0) this.error(`privacy policy operator details are placeholders: ${missing.join(", ")} (src/features/privacy/operator.ts)`);
    },
  };
}

export default defineConfig({
  plugins: [react(), cspMeta(), devServiceWorker(), requireOperator()],
  define: {
    __CACHE_VERSION__: JSON.stringify("dev"),
    __SHELL_ASSETS__: "[]",
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": apiTarget,
      "/_dev": apiTarget,
    },
  },
  preview: {
    port: 4173,
    proxy: {
      "/api": apiTarget,
      "/_dev": apiTarget,
    },
  },
});
