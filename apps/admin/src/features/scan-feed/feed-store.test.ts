import { describe, expect, it } from "vitest";
import { customer, feedScan, redemption } from "../../test-utils.tsx";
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
