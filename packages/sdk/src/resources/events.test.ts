import { describe, expect, expectTypeOf, it } from "vitest";
import { createClient, type GuestEvent, type ProgramConfig, type RegisterEvent } from "../index.ts";
import { fakeFetch, sse } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";

describe("event streams", () => {
  it("reads guest events from /guest/events", async () => {
    const f = fakeFetch([sse(['id: 1\nevent: redemption.requested\ndata: {"redemption":{"id":"rdm_1"}}\n\n'])]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    for await (const ev of c.guest.events()) {
      expect(ev.type).toBe("redemption.requested");
      if (ev.type === "redemption.requested") expect(ev.data.redemption.id).toBe("rdm_1");
      break;
    }
    expect(f.calls[0]?.url).toBe(`${base}/guest/events`);
  });

  it("types every event of both streams", () => {
    expectTypeOf<RegisterEvent["type"]>().toEqualTypeOf<
      "scan.created" | "accrual.created" | "customer.pushReady" | "redemption.requested" | "redemption.confirmed" | "redemption.expired" | "pack.changed"
    >();
    expectTypeOf<GuestEvent["type"]>().toEqualTypeOf<
      "accrual.created" | "customer.pushReady" | "redemption.requested" | "redemption.confirmed" | "redemption.expired" | "pack.changed"
    >();
  });

  it("accepts welcome and carryOver in program config", () => {
    const cfg: ProgramConfig = {
      mechanic: "stamps",
      counters: { stamps: { maxPerOperation: 3, welcome: 1, carryOver: false } },
      rewards: [{ id: "free-coffee", counter: "stamps", cost: 6 }],
    };
    expect(cfg.counters["stamps"]?.welcome).toBe(1);
  });
});
