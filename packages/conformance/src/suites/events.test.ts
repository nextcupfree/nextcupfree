import type { RegisterEvent } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import { Actor, loc, protocolError, world, type World } from "../support.ts";

/** Collects events of a register stream in the background. */
function listen(actor: Actor, registerId: string, lastEventId?: string) {
  const ctrl = new AbortController();
  const events: Array<RegisterEvent & { at: number }> = [];
  const waiters: Array<() => void> = [];
  const opts = lastEventId === undefined ? { signal: ctrl.signal } : { signal: ctrl.signal, lastEventId };
  const done = (async () => {
    for await (const ev of actor.client.registers.events(registerId, opts)) {
      events.push({ ...ev, at: performance.now() });
      for (const w of waiters.splice(0)) w();
    }
  })().catch((err: unknown) => {
    if (!ctrl.signal.aborted) throw err;
  });
  return {
    events,
    stop: async () => {
      ctrl.abort();
      await done;
    },
    /** Waits until pred matches an event. */
    async waitFor<T extends RegisterEvent>(pred: (ev: RegisterEvent) => ev is T, timeoutMs = 3000): Promise<T & { at: number }> {
      const deadline = performance.now() + timeoutMs;
      for (;;) {
        const hit = events.find((e) => pred(e));
        if (hit) return hit as T & { at: number };
        const left = deadline - performance.now();
        if (left <= 0) throw new Error(`no matching event within ${timeoutMs} ms; got ${events.map((e) => e.type).join(", ")}`);
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
          setTimeout(resolve, left);
        });
      }
    },
  };
}

type ScanEvent = Extract<RegisterEvent, { type: "scan.created" }>;
type AccrualEvent = Extract<RegisterEvent, { type: "accrual.created" }>;
const isScan = (e: RegisterEvent): e is ScanEvent => e.type === "scan.created";
const isAccrual = (e: RegisterEvent): e is AccrualEvent => e.type === "accrual.created";
const scanOf = (id: string) => (e: RegisterEvent): e is ScanEvent => isScan(e) && e.data.id === id;

/** Lets a fresh stream subscribe before the first change. */
const settle = () => new Promise((r) => setTimeout(r, 300));

describe("register events", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("delivers scan.created within 200 ms of the scan", async () => {
    const reg = loc(w.a, 0);
    const l = listen(w.ownerA, reg.registerId);
    try {
      await settle();
      const started = performance.now();
      const r = await w.guest.client.guest.scan({ registerCode: reg.registerCode });
      const ev = await l.waitFor(scanOf(r.scan.id));
      expect(ev.data.customer.id).toBe(r.customer.id);
      expect(ev.data.marker).toBe(r.customer.marker);
      expect(ev.at - started).toBeLessThan(200);
    } finally {
      await l.stop();
    }
  });

  it("delivers accrual.created to the given register only", async () => {
    const l0 = listen(w.ownerA, loc(w.a, 0).registerId);
    const l1 = listen(w.ownerA, loc(w.a, 1).registerId);
    try {
      await settle();
      const scan = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
      const r = await w.ownerA.client.commands.accrualCreate({
        customerId: scan.customer.id, programId: w.a.programId, counter: "stamps", amount: 2, registerId: loc(w.a, 0).registerId,
      });
      const ev = await l0.waitFor(isAccrual);
      expect(ev.data).toMatchObject({ balance: 2, operation: { id: r.operation.id } });
      await settle();
      expect(l1.events).toHaveLength(0);
    } finally {
      await Promise.all([l0.stop(), l1.stop()]);
    }
  });

  it("replays missed events after Last-Event-ID without duplicates", async () => {
    const reg = loc(w.a, 0);
    const first = listen(w.ownerA, reg.registerId);
    await settle();
    await w.guest.client.guest.scan({ registerCode: reg.registerCode });
    const seen = await first.waitFor(isScan);
    await first.stop();

    const missed = await new Actor("late guest").client.guest.scan({ registerCode: reg.registerCode });
    const resumed = listen(w.ownerA, reg.registerId, seen.id);
    try {
      await resumed.waitFor(scanOf(missed.scan.id));
      const ids = resumed.events.map((e) => e.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).not.toContain(seen.id);
    } finally {
      await resumed.stop();
    }
  });

  it("refuses foreign registers", async () => {
    const err = await protocolError(async () => {
      for await (const _ of w.ownerB.client.registers.events(loc(w.a, 0).registerId)) break;
    });
    expect(err).toMatchObject({ code: "NOT_FOUND", status: 404 });
  });
});
