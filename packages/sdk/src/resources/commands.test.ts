import { describe, expect, it } from "vitest";
import { createClient, ProtocolError } from "../index.ts";
import { fakeFetch, header, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";

const business = {
  id: "biz_1",
  name: "Кофейня",
  plan: { id: "trial", features: ["broadcasts", "reminders"], quotas: {} },
  trial: { status: "active", endsAt: "2026-12-23T12:00:00Z" },
  createdAt: "2026-12-01T00:00:00Z",
};

describe("commands.startTrial", () => {
  it("posts without a body, sends the given key and returns the Business", async () => {
    const f = fakeFetch([json(200, business)]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.commands.startTrial({ idempotencyKey: "key-1" });
    expect(f.calls[0]?.url).toBe(`${base}/commands/trial.start`);
    expect(f.calls[0]?.init.body).toBeUndefined();
    expect(header(f.calls[0], "Idempotency-Key")).toBe("key-1");
    expect(out.trial).toEqual({ status: "active", endsAt: "2026-12-23T12:00:00Z" });
    expect(out.plan.id).toBe("trial");
  });

  it("surfaces a used Trial as VALIDATION_FAILED with the reason", async () => {
    const f = fakeFetch([json(400, { error: { code: "VALIDATION_FAILED", message: "x", details: { field: "trial", reason: "used" } } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const err = await c.commands.startTrial().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProtocolError);
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "trial", reason: "used" } });
  });
});
