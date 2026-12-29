import { describe, expect, it } from "vitest";
import { customer, customerPack, feedScan, redemption } from "../../test-utils.tsx";
import type { RegisterEvent } from "../../shared/types.ts";
import { eventActions, feedReducer, feedWindowMs, initialFeedState, redemptionKey, type FeedAction, type FeedState } from "./feed-store.ts";

const at = (minutesAgo: number, now = Date.parse("2026-12-08T12:00:00Z")) => new Date(now - minutesAgo * 60_000).toISOString();

function run(actions: FeedAction[], state: FeedState = initialFeedState): FeedState {
  return actions.reduce(feedReducer, state);
}

describe("feedReducer", () => {
  it("keeps the newest scan on top and updates a repeated scan in place", () => {
    const a = feedScan({ id: "scn_a", scannedAt: at(5) });
    const b = feedScan({ id: "scn_b", scannedAt: at(3), customer: customer({ id: "cus_2", marker: "🐻 12" }) });
    const repeated = { ...a, scannedAt: at(1) };
    const state = run([
      { type: "scanCreated", scan: a },
      { type: "scanCreated", scan: b },
      { type: "scanCreated", scan: repeated },
    ]);
    expect(state.scans.map((s) => s.id)).toEqual(["scn_a", "scn_b"]);
    expect(state.scans[0]?.scannedAt).toBe(at(1));
  });

  it("updates Customers from events without adding scans for unknown ones", () => {
    const state = run([{ type: "customer", customer: customer({ id: "cus_9", pushReady: true }) }]);
    expect(state.scans).toEqual([]);
    expect(state.customers["cus_9"]?.pushReady).toBe(true);
  });

  describe("the name, the birthday and the tier (not every view has them)", () => {
    const tiers = { prg_1: { level: "silver", value: 5 } };
    const named = customer({ attrs: { client: { name: "Аня" } }, birthdayBonus: { prg_1: "available" }, tiers });
    const known = run([{ type: "customer", customer: named }]);

    it("keeps the known attrs when an event has none, and takes new ones", () => {
      const scan = feedScan({ customer: customer({ balances: { prg_1: { stamps: 4 } } }) });
      const state = run([{ type: "scanCreated", scan }], known);
      expect(state.customers["cus_1"]).toMatchObject({ balances: { prg_1: { stamps: 4 } }, attrs: { client: { name: "Аня" } } });
      const renamed = run([{ type: "customer", customer: customer({ attrs: { client: { name: "Анна" } } }) }], known);
      expect(renamed.customers["cus_1"]?.attrs).toEqual({ client: { name: "Анна" } });
    });

    it("a scan and an accrual tell the birthday and the tier of now; the other views keep the known ones", () => {
      const plain = customer({ pushReady: true });
      expect(run([{ type: "scanCreated", scan: feedScan({ customer: plain }) }], known).customers["cus_1"]).not.toHaveProperty("birthdayBonus");
      expect(run([{ type: "customer", customer: plain }], known).customers["cus_1"]).not.toHaveProperty("birthdayBonus");
      for (const action of [
        { type: "customer", customer: plain, partial: true },
        { type: "redemption", redemption: redemption(), customer: plain },
        { type: "loaded", scans: [feedScan({ customer: plain })], pending: [] },
      ] satisfies FeedAction[]) {
        expect(run([action], known).customers["cus_1"]).toMatchObject({ pushReady: true, birthdayBonus: { prg_1: "available" }, tiers });
      }
    });

    it("loaded details bring the attrs and only fill what is missing", () => {
      const bare = run([{ type: "customer", customer: customer({ balances: { prg_1: { stamps: 4 } } }) }]);
      const filled = run([{ type: "customerDetails", customer: named }], bare).customers["cus_1"];
      expect(filled).toEqual({ ...named, balances: { prg_1: { stamps: 4 } } });
      const given = run([{ type: "customer", customer: customer({ birthdayBonus: { prg_1: "given" } }) }]);
      expect(run([{ type: "customerDetails", customer: named }], given).customers["cus_1"]?.birthdayBonus).toEqual({ prg_1: "given" });
    });

    it("loaded details without a name remove it; an unknown Customer is stored whole", () => {
      expect(run([{ type: "customerDetails", customer: customer() }], known).customers["cus_1"]?.attrs).toBeUndefined();
      expect(run([{ type: "customerDetails", customer: named }]).customers["cus_1"]).toEqual(named);
    });
  });

  it("merges a snapshot: fresher customers, no duplicate scans", () => {
    const scan = feedScan({ scannedAt: at(2) });
    const fresh = feedScan({ scannedAt: at(2), customer: customer({ balances: { prg_1: { stamps: 5 } } }) });
    const state = run([
      { type: "scanCreated", scan },
      { type: "loaded", scans: [fresh], pending: [] },
    ]);
    expect(state.scans).toHaveLength(1);
    expect(state.customers["cus_1"]?.balances["prg_1"]?.["stamps"]).toBe(5);
  });

  it("restores pending Redemptions from the snapshot", () => {
    const pending = redemption();
    const state = run([{ type: "loaded", scans: [], pending: [pending] }]);
    expect(state.redemptions[redemptionKey("cus_1", "prg_1")]).toEqual(pending);
  });

  it("takes the confirmation with its new balance", () => {
    const pending = redemption();
    const confirmed = { ...pending, status: "confirmed" as const, confirmedAt: at(0) };
    const state = run([
      { type: "redemption", redemption: pending },
      { type: "redemption", redemption: confirmed, customer: customer({ balances: { prg_1: { stamps: 0 } } }) },
    ]);
    expect(state.redemptions[redemptionKey("cus_1", "prg_1")]?.status).toBe("confirmed");
    expect(state.customers["cus_1"]?.balances["prg_1"]?.["stamps"]).toBe(0);
  });

  it("never takes a final status back to pending (replayed event or stale snapshot)", () => {
    const pending = redemption();
    const expired = { ...pending, status: "expired" as const };
    const state = run([
      { type: "redemption", redemption: expired },
      { type: "redemption", redemption: pending },
      { type: "loaded", scans: [], pending: [pending] },
    ]);
    expect(state.redemptions[redemptionKey("cus_1", "prg_1")]?.status).toBe("expired");
  });

  it("lets a new Redemption replace an older one of the same Customer and Program", () => {
    const old = redemption({ id: "rdm_old", status: "cancelled", requestedAt: at(4) });
    const next = redemption({ id: "rdm_new", requestedAt: at(1) });
    const state = run([
      { type: "redemption", redemption: old },
      { type: "redemption", redemption: next },
    ]);
    expect(state.redemptions[redemptionKey("cus_1", "prg_1")]?.id).toBe("rdm_new");
  });

  it("drops scans older than 30 minutes", () => {
    const now = Date.parse("2026-12-08T12:00:00Z");
    const state = run([
      { type: "scanCreated", scan: feedScan({ id: "scn_old", scannedAt: new Date(now - feedWindowMs - 1000).toISOString() }) },
      { type: "scanCreated", scan: feedScan({ id: "scn_new", scannedAt: at(29, now) }) },
      { type: "prune", now },
    ]);
    expect(state.scans.map((s) => s.id)).toEqual(["scn_new"]);
  });
});

describe("eventActions", () => {
  it("maps every Register event", () => {
    const scan = feedScan();
    const c = customer();
    const r = redemption();
    const events = [
      { id: "1", type: "scan.created", data: scan },
      { id: "2", type: "accrual.created", data: { operation: {}, balance: 4, customer: c } },
      { id: "3", type: "customer.pushReady", data: { customer: c } },
      { id: "4", type: "redemption.confirmed", data: { redemption: r, customer: c, balance: 0 } },
    ] as unknown as RegisterEvent[];
    expect(events.map((e) => eventActions(e)[0]?.type)).toEqual(["scanCreated", "customer", "customer", "redemption"]);
  });
});

describe("balance from a command result", () => {
  it("keeps what events changed meanwhile (e.g. the tier)", () => {
    const stale = { id: "cus_1", marker: "🦊 1", pushReady: false, balances: { prg_1: { stamps: 1 } } };
    const fresh = { ...stale, balances: { prg_1: { stamps: 3 } }, tiers: { prg_1: { level: "silver", value: 1 } } };
    let state = feedReducer(initialFeedState, { type: "customer", customer: fresh });
    state = feedReducer(state, { type: "balance", customer: stale, programId: "prg_1", counter: "stamps", balance: 3 });
    expect(state.customers["cus_1"]).toEqual(fresh);
  });
});

describe("packs loaded after a command", () => {
  const pack = (left: number) => customerPack({ left });
  const state = (packs?: ReturnType<typeof pack>[]): FeedState => ({ ...initialFeedState, customers: { cus_1: customer(packs ? { packs } : {}) } });

  it("replace the ones known when the command started", () => {
    const known = [pack(7)];
    const next = feedReducer(state(known), { type: "packs", customerId: "cus_1", packs: [pack(6)], known });
    expect(next.customers["cus_1"]?.packs).toEqual([pack(6)]);
    expect(feedReducer(next, { type: "packs", customerId: "cus_1", packs: undefined, known: next.customers["cus_1"]?.packs }).customers["cus_1"]).not.toHaveProperty("packs");
    expect(feedReducer(state(), { type: "packs", customerId: "cus_1", packs: [pack(10)], known: undefined }).customers["cus_1"]?.packs).toEqual([pack(10)]);
  });

  it("do not replace what an event has brought meanwhile", () => {
    const current = state([pack(5)]);
    expect(feedReducer(current, { type: "packs", customerId: "cus_1", packs: [pack(6)], known: [pack(7)] })).toBe(current);
  });

  it("does nothing for an unknown Customer", () => {
    expect(feedReducer(initialFeedState, { type: "packs", customerId: "cus_1", packs: [pack(6)], known: undefined })).toBe(initialFeedState);
  });
});
