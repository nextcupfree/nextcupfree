import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

/**
 * Mirrors apps/client (docs/security.md); `connect-src 'none'`: the demo has no server at all.
 * The host must allow framing by the page itself (`frame-ancestors 'self'`), which a meta tag cannot say.
 */
export const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'none'",
  "frame-src 'self'",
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

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  appType: "mpa",
  plugins: [react(), cspMeta()],
  define: {
    // Only the Owner's pages print guest links; the demo visitor is a Cashier.
    __GUEST_APP_URL__: JSON.stringify("https://nextcupfree.com"),
  },
  build: {
    rolldownOptions: { input: { index: page("index.html"), phone: page("phone.html"), register: page("register.html") } },
  },
  server: { port: 5175, strictPort: true },
  preview: { port: 4175 },
});
