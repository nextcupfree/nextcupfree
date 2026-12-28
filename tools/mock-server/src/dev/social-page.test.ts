import { afterEach, describe, expect, it } from "vitest";
import { type Running, start } from "../server.ts";
import { loadConfig, parseSocialProviders } from "../platform/config.ts";

describe("MOCK_SOCIAL_PROVIDERS", () => {
  it("enables the five providers by default and none with off", () => {
    expect(loadConfig({ PORT: "0" }).socialProviders).toEqual(["telegram", "yandex", "vk", "google", "apple"]);
    expect(parseSocialProviders("off")).toEqual([]);
    expect(parseSocialProviders(" ")).toEqual([]);
    expect(parseSocialProviders("vk, vk,telegram")).toEqual(["vk", "telegram"]);
    expect(() => parseSocialProviders("Yandex ID")).toThrow(/bad provider id/);
  });
});

describe("/_dev/social/{provider}", () => {
  let running: Running | undefined;
  afterEach(async () => {
    await running?.close();
    running = undefined;
  });

  /** Starts «Привязать кабинет» without a device; returns the authorize URL and the binding cookie. */
  async function started(provider: string) {
    running = await start(loadConfig({ PORT: "0" }));
    const res = await fetch(`${running.url}/api/v1/guest/recovery/social/${provider}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: running.url },
      body: JSON.stringify({ returnTo: "/" }),
    });
    expect(res.status).toBe(200);
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("ncf_social=")) ?? "";
    expect(cookie).toContain("Path=/api/v1/");
    expect(cookie).toContain("Max-Age=600");
    const { authorizeUrl } = (await res.json()) as { authorizeUrl: string };
    return { authorizeUrl, state: new URL(authorizeUrl).searchParams.get("state") ?? "" };
  }

  it("is the authorize URL and asks for the provider account", async () => {
    const { authorizeUrl, state } = await started("yandex");
    expect(authorizeUrl).toBe(`${running?.url}/_dev/social/yandex?state=${state}`);
    const res = await fetch(authorizeUrl);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("form-action 'self' http://localhost:5173 http://localhost:5174");
    const html = await res.text();
    expect(html).toContain("Яндекс ID");
    expect(html).toContain('name="email"');
    expect(html).toContain(`value="${state}"`);
  });

  it("sends the browser back to the app with the state and a code", async () => {
    const { authorizeUrl, state } = await started("telegram");
    expect(await (await fetch(authorizeUrl)).text()).not.toContain('name="email"');
    const res = await fetch(authorizeUrl.split("?")[0] ?? "", {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ state, subject: "anna", email: "a@b.ru" }).toString(),
    });
    expect(res.status).toBe(303);
    const back = new URL(res.headers.get("location") ?? "");
    expect(`${back.origin}${back.pathname}`).toBe("http://localhost:5173/social/telegram");
    expect(back.searchParams.get("state")).toBe(state);
    const code = back.searchParams.get("code") ?? "";
    // Simulated Telegram, like Telegram, reports no email.
    expect(running?.app.store.socialCodes.get(code)).toMatchObject({ provider: "telegram", subject: "anna" });
    expect(running?.app.store.socialCodes.get(code)?.email).toBeUndefined();
  });

  it("answers like Apple with a form to the app's socialReturn, which keeps state and code only", async () => {
    const { authorizeUrl, state } = await started("apple");
    expect(await (await fetch(authorizeUrl)).text()).toContain('name="email"');
    const res = await fetch(authorizeUrl.split("?")[0] ?? "", {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ state, subject: "anna", email: "anna@privaterelay.appleid.com", emailVerified: "1" }).toString(),
    });
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('action="http://localhost:5173/api/v1/social/apple/return/guest"');
    const fields = Object.fromEntries([...html.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], (m[2] ?? "").replace(/&#34;/g, '"')]));
    expect(fields["state"]).toBe(state);
    expect(fields["user"]).toContain("firstName");
    expect(running?.app.store.socialCodes.get(fields["code"] ?? "")).toMatchObject({ provider: "apple", email: "anna@privaterelay.appleid.com" });

    // The app origin proxies /api to the mock; here the form goes to the mock directly, from Apple's origin.
    const back = await fetch(`${running?.url}/api/v1/social/apple/return/guest`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: "https://appleid.apple.com" },
      body: new URLSearchParams(fields as Record<string, string>).toString(),
    });
    expect(back.status).toBe(303);
    expect(back.headers.get("referrer-policy")).toBe("no-referrer");
    const location = new URL(back.headers.get("location") ?? "");
    expect(`${location.origin}${location.pathname}`).toBe("http://localhost:5173/social/apple");
    expect(Object.fromEntries(location.searchParams)).toEqual({ state, code: fields["code"] });
  });

  it("answers 404 for an unknown state and without test support", async () => {
    running = await start(loadConfig({ PORT: "0" }));
    expect((await fetch(`${running.url}/_dev/social/vk?state=nope`)).status).toBe(404);
    await running.close();
    running = await start(loadConfig({ PORT: "0", MOCK_TEST_SUPPORT: "0" }));
    expect((await fetch(`${running.url}/_dev/social/vk?state=nope`)).status).not.toBe(200);
  });
});
