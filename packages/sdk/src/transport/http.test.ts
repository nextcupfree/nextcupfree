import { describe, expect, it } from "vitest";
import { ProtocolError, Transport } from "./http.ts";
import { fakeFetch, header, json } from "./test-helpers.ts";

const base = "http://server.test/api/v1";

describe("Transport", () => {
  it("joins the base URL, query and sends JSON", async () => {
    const f = fakeFetch([json(200, { ok: true })]);
    const t = new Transport({ baseUrl: base, fetch: f.fetch });
    const out = await t.request<{ ok: boolean }>("GET", "/registers/reg_1/scans", { query: { since: "2026-12-07T10:00:00Z", none: undefined } });
    expect(out).toEqual({ ok: true });
    expect(f.calls[0]?.url).toBe(`${base}/registers/reg_1/scans?since=2026-12-07T10%3A00%3A00Z`);
    expect(f.calls[0]?.init.credentials).toBe("include");
  });

  it("sends a fresh Idempotency-Key on every mutation", async () => {
    const f = fakeFetch([json(200, {}), json(200, {})]);
    const t = new Transport({ baseUrl: base, fetch: f.fetch });
    await t.request("POST", "/guest/scan", { body: { registerCode: "x" } });
    await t.request("POST", "/guest/scan", { body: { registerCode: "x" } });
    const k1 = header(f.calls[0], "Idempotency-Key");
    const k2 = header(f.calls[1], "Idempotency-Key");
    expect(k1).toMatch(/^[\w-]{8,128}$/);
    expect(k2).toMatch(/^[\w-]{8,128}$/);
    expect(k1).not.toBe(k2);
    expect(header(f.calls[0], "Content-Type")).toBe("application/json");
    expect(f.calls[0]?.init.body).toBe(JSON.stringify({ registerCode: "x" }));
  });

  it("sends a given Idempotency-Key, so a manual retry repeats the same mutation", async () => {
    const f = fakeFetch([json(200, {}), json(200, {})]);
    const t = new Transport({ baseUrl: base, fetch: f.fetch });
    await t.request("POST", "/commands/accrual.create", { body: {}, idempotencyKey: "key-accrual-1" });
    await t.request("POST", "/commands/accrual.create", { body: {}, idempotencyKey: "key-accrual-1" });
    expect(header(f.calls[0], "Idempotency-Key")).toBe("key-accrual-1");
    expect(header(f.calls[1], "Idempotency-Key")).toBe("key-accrual-1");
  });

  it("does not send Idempotency-Key on reads", async () => {
    const f = fakeFetch([json(200, {})]);
    await new Transport({ baseUrl: base, fetch: f.fetch }).request("GET", "/meta");
    expect(header(f.calls[0], "Idempotency-Key")).toBeNull();
  });

  it("retries network errors and 5xx with the same key", async () => {
    const f = fakeFetch([new TypeError("network down"), json(503, { error: { code: "INTERNAL", message: "x" } }), json(200, { done: 1 })]);
    const t = new Transport({ baseUrl: base, fetch: f.fetch, retryDelayMs: 0 });
    const out = await t.request("POST", "/commands/accrual.create", { body: { amount: 1 } });
    expect(out).toEqual({ done: 1 });
    expect(f.calls).toHaveLength(3);
    const keys = new Set(f.calls.map((c) => header(c, "Idempotency-Key")));
    expect(keys.size).toBe(1);
  });

  it("gives up after the retry budget", async () => {
    const f = fakeFetch([new TypeError("a"), new TypeError("b"), new TypeError("c")]);
    const t = new Transport({ baseUrl: base, fetch: f.fetch, retries: 2, retryDelayMs: 0 });
    await expect(t.request("POST", "/guest/scan", { body: {} })).rejects.toMatchObject({ code: "NETWORK" });
    expect(f.calls).toHaveLength(3);
  });

  it("does not retry 4xx", async () => {
    const f = fakeFetch([json(422, { error: { code: "LIMIT_EXCEEDED", message: "limit", details: { limit: "maxPerDay" } } })]);
    const t = new Transport({ baseUrl: base, fetch: f.fetch, retryDelayMs: 0 });
    const err = await t.request("POST", "/commands/accrual.create", { body: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProtocolError);
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", status: 422, details: { limit: "maxPerDay" } });
    expect(f.calls).toHaveLength(1);
  });

  it("carries the X-Request-Id of a failed response", async () => {
    const f = fakeFetch([json(404, { error: { code: "NOT_FOUND", message: "x" } }, { "x-request-id": "req-42" })]);
    const err = await new Transport({ baseUrl: base, fetch: f.fetch }).request("GET", "/meta").catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "NOT_FOUND", requestId: "req-42" });
  });

  it("does not retry 501 NOT_IMPLEMENTED", async () => {
    const f = fakeFetch([json(501, { error: { code: "NOT_IMPLEMENTED", message: "x" } })]);
    const err = await new Transport({ baseUrl: base, fetch: f.fetch, retryDelayMs: 0 }).request("POST", "/guest/install-links").catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "NOT_IMPLEMENTED", status: 501 });
    expect(f.calls).toHaveLength(1);
  });

  it("returns undefined for an empty 202", async () => {
    const f = fakeFetch([new Response(null, { status: 202 })]);
    expect(await new Transport({ baseUrl: base, fetch: f.fetch }).request("POST", "/auth/email-link", { body: {} })).toBeUndefined();
  });

  it("maps 429 to RATE_LIMITED with retryAfterSeconds", async () => {
    const f = fakeFetch([json(429, { error: { code: "RATE_LIMITED", message: "slow down", details: { retryAfterSeconds: 7 } } }, { "retry-after": "7" })]);
    const err = await new Transport({ baseUrl: base, fetch: f.fetch }).request("POST", "/guest/scan", { body: {} }).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "RATE_LIMITED", status: 429, details: { retryAfterSeconds: 7 } });
  });

  it("wraps a non-envelope error body", async () => {
    const f = fakeFetch([new Response("gateway", { status: 502 }), new Response("gateway", { status: 502 }), new Response("gateway", { status: 502 })]);
    const err = await new Transport({ baseUrl: base, fetch: f.fetch, retryDelayMs: 0 }).request("GET", "/meta").catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "INTERNAL", status: 502 });
  });

  it("returns undefined for 204", async () => {
    const f = fakeFetch([new Response(null, { status: 204 })]);
    expect(await new Transport({ baseUrl: base, fetch: f.fetch }).request("POST", "/_test/reset")).toBeUndefined();
  });

  it("passes extra headers", async () => {
    const f = fakeFetch([json(200, {})]);
    await new Transport({ baseUrl: base, fetch: f.fetch, headers: { Origin: "http://app.test" } }).request("GET", "/meta");
    expect(header(f.calls[0], "Origin")).toBe("http://app.test");
  });
});
