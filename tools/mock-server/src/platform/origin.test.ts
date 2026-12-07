import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { App } from "../app.ts";
import { loadConfig } from "./config.ts";
import { deviceCookie } from "./cookies.ts";
import { checkOrigin } from "./origin.ts";

function mutation(origin: string): IncomingMessage {
  return { method: "POST", url: "/api/v1/guest/scan", headers: { origin } } as unknown as IncomingMessage;
}

describe("allowed origins", () => {
  const app = new App(loadConfig({}));
  app.listening(4010);
  const cookies = { [deviceCookie]: "dev_token" };

  it("allows the guest app origin for cookie-authenticated mutations", () => {
    expect(() => checkOrigin(mutation("http://localhost:5173"), cookies, app.allowedOrigins())).not.toThrow();
  });

  it("allows the admin app origin for cookie-authenticated mutations", () => {
    expect(() => checkOrigin(mutation("http://localhost:5174"), cookies, app.allowedOrigins())).not.toThrow();
  });

  it("allows a configured guest app URL", () => {
    const custom = new App(loadConfig({ MOCK_GUEST_APP_URL: "http://192.168.1.5:5173/" }));
    custom.listening(4010);
    expect(custom.allowedOrigins().has("http://192.168.1.5:5173")).toBe(true);
  });

  it("rejects a foreign origin", () => {
    expect(() => checkOrigin(mutation("http://evil.example"), cookies, app.allowedOrigins())).toThrow(/origin not allowed/);
  });
});
