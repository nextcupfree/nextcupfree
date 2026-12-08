// E2E against the mock server: production builds of both apps served by `vite preview`.
// Set E2E_SKIP_BUILD=1 to reuse existing `dist/` folders on local reruns.
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { adminUrl, guestUrl, mockPort, mockUrl } from "./src/urls.ts";

const ci = !!process.env["CI"];
const root = fileURLToPath(new URL("../..", import.meta.url));
const mockDir = fileURLToPath(new URL("../mock-server", import.meta.url));
const build = (app: string): string => (process.env["E2E_SKIP_BUILD"] === "1" ? "" : `pnpm --filter ${app} build && `);
const preview = (app: string, port: number): string => `${build(app)}pnpm --filter ${app} preview --port ${port} --strictPort`;

export default defineConfig({
  testDir: "specs",
  workers: 1,
  fullyParallel: false,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: ci ? [["list"], ["github"]] : [["list"], ["html", { open: "never" }]],
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // `channel: "chromium"` runs the full Chromium in the new headless mode: the default headless
  // shell reports `Notification.permission` as "denied" even after `grantPermissions`.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: "chromium", locale: "en-US" } }],
  webServer: [
    {
      command: "node src/main.ts",
      cwd: mockDir,
      url: `${mockUrl}/api/v1/meta`,
      env: {
        PORT: String(mockPort),
        HOST: "127.0.0.1",
        LOG_LEVEL: "warn",
        MOCK_GUEST_APP_URL: guestUrl,
        MOCK_ADMIN_APP_URL: adminUrl,
      },
      reuseExistingServer: false,
      timeout: 30_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: preview("@nextcupfree/client", 4173),
      cwd: root,
      url: guestUrl,
      env: { MOCK_URL: mockUrl },
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      command: preview("@nextcupfree/admin", 4174),
      cwd: root,
      url: adminUrl,
      env: { MOCK_URL: mockUrl, GUEST_APP_URL: guestUrl },
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
