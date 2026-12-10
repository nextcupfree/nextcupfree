import { describe, expect, it } from "vitest";
import { createClient, type GuestSocialResult, type SocialIdentity, type SocialStaffResult } from "../index.ts";
import { fakeFetch, header, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";

describe("social sign-in", () => {
  it("starts guest linking without a body and returns the provider URL", async () => {
    const f = fakeFetch([json(200, { authorizeUrl: "https://oauth.yandex.ru/authorize?x=1", expiresAt: "2026-12-10T10:10:00Z" })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.guest.recovery.social.start("yandex");
    expect(out.authorizeUrl).toBe("https://oauth.yandex.ru/authorize?x=1");
    expect(f.calls[0]?.init.body).toBeUndefined();
  });

  it("completes with the caller's Idempotency-Key so a retry is replayed", async () => {
    const result: SocialStaffResult = { outcome: "checkEmail" };
    const f = fakeFetch([json(200, result)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.auth.social.complete({ state: "s".repeat(43), params: { code: "c1" } }, { idempotencyKey: "social-key-1" });
    expect(out).toEqual(result);
    expect(header(f.calls[0]!, "Idempotency-Key")).toBe("social-key-1");
  });

  it("returns the outcome and cards of a guest completion", async () => {
    const result: GuestSocialResult = { outcome: "joined", returnTo: "/", cards: [] };
    const f = fakeFetch([json(200, result)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.guest.recovery.social.complete({ state: "s".repeat(43), params: {} }, { idempotencyKey: "social-key-2" });
    expect(out.outcome).toBe("joined");
    expect(header(f.calls[0]!, "Idempotency-Key")).toBe("social-key-2");
  });

  it("encodes the provider in the path", async () => {
    const f = fakeFetch([new Response(null, { status: 204 })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    await c.auth.social.unlink("a/b");
    expect(f.calls[0]?.url).toBe(`${base}/auth/social/a%2Fb`);
  });

  it("keeps the refusal reason of VALIDATION_FAILED", async () => {
    const f = fakeFetch([json(400, { error: { code: "VALIDATION_FAILED", message: "x", details: { field: "provider", reason: "notLinked" } } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const err = await c.guest.recovery.social.complete({ state: "s".repeat(43), params: {} }).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "provider", reason: "notLinked" } });
  });

  it("types the providers of the metadata and the Linked accounts", async () => {
    const identity: SocialIdentity = { provider: "telegram", linkedAt: "2026-12-10T10:00:00Z" };
    const f = fakeFetch([json(200, { protocol: "0.1.0-beta.1", supports: ">=0.1.0-beta.1 <0.2.0", socialProviders: ["vk"] }), json(200, { identities: [identity] })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const meta = await c.meta();
    const providers: string[] = meta.socialProviders ?? [];
    expect(providers).toEqual(["vk"]);
    expect((await c.auth.social.list()).identities).toEqual([identity]);
  });
});
