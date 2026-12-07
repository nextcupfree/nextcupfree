import { describe, expect, it } from "vitest";
import { IdempotencyStore, requestHash } from "./idempotency.ts";

describe("IdempotencyStore", () => {
  const t0 = Date.parse("2026-12-07T12:00:00Z");
  const reply = { status: 200, body: { balance: 1 } };

  it("replays the stored reply for the same request", () => {
    const s = new IdempotencyStore();
    const h = requestHash({ body: { a: 1, b: 2 } });
    expect(s.lookup("k", h, t0)).toBeUndefined();
    s.store("k", h, reply, t0);
    expect(s.lookup("k", requestHash({ body: { b: 2, a: 1 } }), t0 + 1000)).toEqual(reply);
  });

  it("refuses the same key with another request", () => {
    const s = new IdempotencyStore();
    s.store("k", requestHash({ body: { a: 1 } }), reply, t0);
    expect(() => s.lookup("k", requestHash({ body: { a: 2 } }), t0)).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
  });

  it("stores only successful replies and forgets them after 24 hours", () => {
    const s = new IdempotencyStore();
    const h = requestHash({});
    s.store("bad", h, { status: 422, body: {} }, t0);
    expect(s.lookup("bad", h, t0)).toBeUndefined();
    s.store("k", h, reply, t0);
    expect(s.lookup("k", h, t0 + 24 * 3600_000 + 1)).toBeUndefined();
  });
});
