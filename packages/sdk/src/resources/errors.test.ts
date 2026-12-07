import { describe, expect, it } from "vitest";
import { createClient, ProtocolError } from "../index.ts";
import { fakeFetch, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";

describe("protocol errors", () => {
  it("surfaces NOT_IMPLEMENTED without retrying", async () => {
    const f = fakeFetch([json(501, { error: { code: "NOT_IMPLEMENTED", message: "x", details: { operation: "listGuestCards" } } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch, retryDelayMs: 0 });
    const err = await c.guest.cards().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProtocolError);
    expect(err).toMatchObject({ code: "NOT_IMPLEMENTED", status: 501, details: { operation: "listGuestCards" } });
    expect(f.calls).toHaveLength(1);
  });

  it("surfaces the carry-over limit with allowed units", async () => {
    const f = fakeFetch([json(422, { error: { code: "LIMIT_EXCEEDED", message: "x", details: { limit: "carryOver", allowed: 2 } } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const err = await c.commands.accrualCreate({ customerId: "cus_1", programId: "prg_1", counter: "stamps", amount: 3 }).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "carryOver", allowed: 2 } });
  });

  it("ends an event stream with NOT_IMPLEMENTED instead of reconnecting", async () => {
    const f = fakeFetch([json(501, { error: { code: "NOT_IMPLEMENTED", message: "x" } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch, reconnectDelayMs: 0 });
    const it = c.guest.events();
    await expect(it.next()).rejects.toMatchObject({ code: "NOT_IMPLEMENTED" });
    expect(f.calls).toHaveLength(1);
  });
});
