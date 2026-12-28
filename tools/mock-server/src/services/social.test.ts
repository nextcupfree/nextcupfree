// Mock-specific behaviour of Social sign-in; the protocol rules are covered by packages/conformance.
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Running, start } from "../server.ts";
import { loadConfig } from "../platform/config.ts";
import { setLogLevel } from "../platform/log.ts";

let running: Running | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  setLogLevel("info");
  await running?.close();
  running = undefined;
});

/** A browser: keeps cookies, sends Origin and an Idempotency-Key on every mutation. */
function browser(base: string) {
  const jar = new Map<string, string>();
  /** States, codes and binding cookies this browser handled (the log test looks for them). */
  const secrets: string[] = [];
  const call = async (method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { Origin: base };
    if (jar.size > 0) headers["Cookie"] = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (method !== "GET") headers["Idempotency-Key"] = crypto.randomUUID();
    const res = await fetch(`${base}/api/v1${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    for (const c of res.headers.getSetCookie()) {
      const [pair = ""] = c.split(";");
      const [name = "", value = ""] = pair.split("=");
      if (value === "" || /Max-Age=0|Max-Age=-/.test(c)) jar.delete(name);
      else {
        jar.set(name, value);
        if (name === "ncf_social") secrets.push(value);
      }
    }
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : undefined) as Record<string, unknown> };
  };
  /** start → simulated provider → complete. */
  const social = async (app: "auth" | "guest", provider: string, subject: string, input: unknown, account: { email?: string } = {}) => {
    const prefix = app === "auth" ? "/auth/social" : "/guest/recovery/social";
    const started = await call("POST", `${prefix}/${provider}/start`, input);
    expect(started.status, JSON.stringify(started.body)).toBe(200);
    const state = new URL(String(started.body["authorizeUrl"])).searchParams.get("state") ?? "";
    const { body } = await call("POST", "/_test/social/authorize", { state, subject, ...account });
    secrets.push(state, ...Object.values(body["params"] as Record<string, string>));
    return call("POST", `${prefix}/complete`, { state, params: body["params"] });
  };
  return { call, social, secrets };
}

async function emailToken(base: string, to: string, kind: string): Promise<string> {
  const res = await fetch(`${base}/api/v1/_test/emails?to=${encodeURIComponent(to)}`);
  const { items } = (await res.json()) as { items: { kind: string; token: string }[] };
  const item = items.find((i) => i.kind === kind);
  if (!item) throw new Error(`no ${kind} email`);
  return item.token;
}

async function signedInOwner(base: string) {
  const b = browser(base);
  const { body } = await b.call("POST", "/_test/businesses", {});
  await b.call("POST", "/_test/staff-sessions", { businessId: body["businessId"], role: "owner" });
  return b;
}

describe("MOCK_SOCIAL_PROVIDERS", () => {
  it("publishes only the listed providers and treats the others as unknown everywhere", async () => {
    running = await start(loadConfig({ PORT: "0", MOCK_SOCIAL_PROVIDERS: "vk" }));
    const guest = browser(running.url);
    expect((await guest.call("GET", "/meta")).body["socialProviders"]).toEqual(["vk"]);
    expect((await guest.call("POST", "/guest/recovery/social/telegram/start", {})).status).toBe(404);
    expect((await guest.call("POST", "/auth/social/yandex/start", { intent: "signIn" })).status).toBe(404);
    const owner = await signedInOwner(running.url);
    expect((await owner.call("DELETE", "/auth/social/telegram")).status).toBe(404);
    expect((await owner.call("DELETE", "/auth/social/vk")).status).toBe(204);
  });

  it("turns Social sign-in off with off", async () => {
    running = await start(loadConfig({ PORT: "0", MOCK_SOCIAL_PROVIDERS: "off" }));
    const { body } = await browser(running.url).call("GET", "/meta");
    expect(body["socialProviders"] ?? []).toEqual([]);
  });
});

describe("sign-up through a provider without a verified email", () => {
  it("links the account when the sign-up email link is opened", async () => {
    running = await start(loadConfig({ PORT: "0" }));
    const b = browser(running.url);
    const out = await b.social("auth", "telegram", "tg-1", { intent: "signUp", businessName: "B", email: "new@example.test" });
    expect(out.body).toEqual({ outcome: "checkEmail" });
    const verified = await b.call("POST", "/auth/email-link/verify", { token: await emailToken(running.url, "new@example.test", "sign-up") });
    expect(verified.status).toBe(200);
    expect(((await b.call("GET", "/auth/social")).body["identities"] as { provider: string }[]).map((i) => i.provider)).toEqual(["telegram"]);
  });

  it("creates the Business without the account when it got linked elsewhere meanwhile", async () => {
    running = await start(loadConfig({ PORT: "0" }));
    const b = browser(running.url);
    await b.social("auth", "telegram", "tg-2", { intent: "signUp", businessName: "B", email: "late@example.test" });
    const owner = await signedInOwner(running.url);
    expect((await owner.social("auth", "telegram", "tg-2", { intent: "link" })).body["outcome"]).toBe("linked");

    const verified = await b.call("POST", "/auth/email-link/verify", { token: await emailToken(running.url, "late@example.test", "sign-up") });
    expect(verified.status).toBe(200);
    expect((await b.call("GET", "/auth/social")).body["identities"]).toEqual([]);
    expect(((await owner.call("GET", "/auth/social")).body["identities"] as unknown[]).length).toBe(1);
  });
});

describe("logs", () => {
  it("carry no provider subject, email, state or code", async () => {
    running = await start(loadConfig({ PORT: "0" }));
    setLogLevel("debug");
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
    const b = browser(running.url);
    const out = await b.social("auth", "yandex", "subject-7f3a", { intent: "signUp", businessName: "B" }, { email: "owner-7f3a@example.test" });
    expect(out.body["outcome"]).toBe("signedIn");
    const guest = browser(running.url);
    expect((await guest.social("guest", "vk", "subject-7f3a", { returnTo: "/" })).status).toBe(400); // notLinked
    const text = lines.join("\n");
    expect(lines.some((l) => l.includes("[mock.social]"))).toBe(true);
    expect(text).not.toContain("subject-7f3a");
    expect(text).not.toContain("owner-7f3a");
    for (const secret of b.secrets.concat(guest.secrets)) expect(text).not.toContain(secret);
  });
});
