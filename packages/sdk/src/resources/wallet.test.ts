import { describe, expect, it } from "vitest";
import { createClient } from "../index.ts";
import type { Coordinates, Location, Meta, TestWalletUpdates, WalletPassLink, WalletProviderId } from "../index.ts";
import { fakeFetch, header, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";
const auth = { device: "dev 1", passType: "pass.com.test", serial: "wps_1", authToken: "t".repeat(32) };
const bytes = (status = 200, headers: Record<string, string> = {}) =>
  new Response(new Uint8Array([0x50, 0x4b, 3, 4]), { status, headers: { "content-type": "application/vnd.apple.pkpass", ...headers } });

describe("guest Wallet passes", () => {
  it("adds a pass with an Idempotency-Key that a retry can reuse", async () => {
    const link: WalletPassLink = { provider: "apple", url: "/api/v1/wallet/apple/download/t1", expiresAt: "2026-12-11T10:10:00Z" };
    const f = fakeFetch([json(200, link)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch, locale: "kk" });
    expect(await c.guest.addWalletPass("cus_1", { programId: "prg_1", provider: "apple" }, { idempotencyKey: "wallet-1" })).toEqual(link);
    expect(f.calls[0]?.url).toBe(`${base}/guest/customers/cus_1/wallet-passes`);
    expect(header(f.calls[0], "Idempotency-Key")).toBe("wallet-1");
    expect(header(f.calls[0], "Accept-Language")).toBe("kk");
  });

  it("surfaces a switched-off provider as NOT_FOUND", async () => {
    const f = fakeFetch([json(404, { error: { code: "NOT_FOUND", message: "x" } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    await expect(c.guest.addWalletPass("cus_1", { programId: "prg_1", provider: "google" })).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("types the Wallet providers in /meta and Location coordinates", () => {
    const providers: WalletProviderId[] = ["apple", "google"];
    const meta: Meta = { protocol: "0.1.0-beta.1", supports: ">=0.1.0-beta.1", walletProviders: providers };
    const coordinates: Coordinates = { lat: 55.75, lng: 37.61 };
    const location: Location = { id: "loc_1", name: "Центр", coordinates, createdAt: "2026-12-11T10:00:00Z" };
    expect(meta.walletProviders).toHaveLength(2);
    expect(location.coordinates?.lat).toBe(55.75);
  });
});

describe("Apple Wallet web service", () => {
  it("downloads a pass as bytes without the JSON Accept", async () => {
    const f = fakeFetch([bytes()]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.walletApple.download("t1");
    expect(out).toBeInstanceOf(Uint8Array);
    expect([...out]).toEqual([0x50, 0x4b, 3, 4]);
  });

  it("registers a device with the ApplePass authorization and returns the status", async () => {
    const f = fakeFetch([new Response(null, { status: 201 }), new Response(null, { status: 200 })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    expect((await c.walletApple.register(auth, { pushToken: "p1" })).status).toBe(201);
    expect(f.calls[0]?.url).toBe(`${base}/wallet/apple/v1/devices/dev%201/registrations/pass.com.test/wps_1`);
    expect(header(f.calls[0], "Authorization")).toBe(`ApplePass ${"t".repeat(32)}`);
    expect((await c.walletApple.register(auth, { pushToken: "p1" })).status).toBe(200);
  });

  it("reports a wrong token as UNAUTHENTICATED with status 401", async () => {
    const f = fakeFetch([json(401, { error: { code: "UNAUTHENTICATED", message: "x" } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    await expect(c.walletApple.pass({ ...auth, authToken: "x".repeat(32) })).rejects.toMatchObject({ status: 401 });
  });

  it("lists changed serials, or nothing on 204", async () => {
    const f = fakeFetch([json(200, { serialNumbers: ["wps_1"], lastUpdated: "17" }), new Response(null, { status: 204 })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    expect(await c.walletApple.serials("dev1", "pass.com.test")).toEqual({ serialNumbers: ["wps_1"], lastUpdated: "17" });
    expect(await c.walletApple.serials("dev1", "pass.com.test", { passesUpdatedSince: "17" })).toBeUndefined();
    expect(f.calls[1]?.url).toBe(`${base}/wallet/apple/v1/devices/dev1/registrations/pass.com.test?passesUpdatedSince=17`);
  });

  it("fetches the latest pass with Last-Modified and treats 304 as not modified", async () => {
    const f = fakeFetch([bytes(200, { "last-modified": "Fri, 11 Dec 2026 10:00:00 GMT" }), new Response(null, { status: 304 })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const first = await c.walletApple.pass(auth);
    expect(first.status).toBe(200);
    expect(first.lastModified).toBe("Fri, 11 Dec 2026 10:00:00 GMT");
    expect(first.bytes.length).toBe(4);
    const second = await c.walletApple.pass(auth, { ifModifiedSince: first.lastModified });
    expect(second.status).toBe(304);
    expect(second.bytes.length).toBe(0);
    expect(header(f.calls[1], "If-Modified-Since")).toBe("Fri, 11 Dec 2026 10:00:00 GMT");
  });
});

describe("test support", () => {
  it("lists the Wallet updates a server would have sent", async () => {
    const updates: TestWalletUpdates = {
      items: [{ provider: "apple", kind: "apns", passId: "wps_1", customerId: "cus_1", balance: { stamps: 3 }, state: "active", at: "2026-12-11T10:00:00Z" }],
    };
    const f = fakeFetch([json(200, updates)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    expect(await c.testSupport.walletUpdates({ customerId: "cus_1" })).toEqual(updates);
  });
});
