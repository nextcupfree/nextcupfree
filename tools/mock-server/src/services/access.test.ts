// Staff session lifetime in the mock; the protocol rule is covered by packages/conformance (auth suite).
import { afterEach, describe, expect, it } from "vitest";
import { type Running, start } from "../server.ts";
import { loadConfig } from "../platform/config.ts";

let running: Running | undefined;
afterEach(async () => {
  await running?.close();
  running = undefined;
});

const day = 24 * 3600;

async function post(base: string, path: string, body: unknown, cookie?: string) {
  const headers: Record<string, string> = { Origin: base, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() };
  if (cookie !== undefined) headers["Cookie"] = cookie;
  return fetch(`${base}/api/v1${path}`, { method: "POST", headers, body: JSON.stringify(body) });
}

describe("staff session lifetime", () => {
  it("sets Max-Age of 30 days and expires the session 30 days after sign-in", async () => {
    running = await start(loadConfig({ PORT: "0" }));
    const base = running.url;
    const business = (await (await post(base, "/_test/businesses", {})).json()) as { businessId: string };
    const signedIn = await post(base, "/_test/staff-sessions", { businessId: business.businessId, role: "owner" });
    const [setCookie = ""] = signedIn.headers.getSetCookie();
    expect(setCookie).toMatch(/^ncf_staff=/);
    expect(setCookie).toContain("Max-Age=2592000");
    const cookie = setCookie.split(";")[0] ?? "";
    const session = async () => (await fetch(`${base}/api/v1/auth/session`, { headers: { Cookie: cookie } })).status;

    await post(base, "/_test/clock", { offsetSeconds: 30 * day - 60 });
    expect(await session()).toBe(200);
    await post(base, "/_test/clock", { offsetSeconds: 30 * day });
    expect(await session()).toBe(401);
  });
});
