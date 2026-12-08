import type { GuestEvent, RegisterEvent } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor, listen, listenGuest, loc, makePushReady, ofType, protocolError, scanIn, settle, skipIfNotImplemented, world, type World,
} from "../support.ts";

type ScanEvent = Extract<RegisterEvent, { type: "scan.created" }>;
type AccrualEvent = Extract<RegisterEvent, { type: "accrual.created" }>;
const isScan = (e: RegisterEvent): e is ScanEvent => e.type === "scan.created";
const isAccrual = (e: RegisterEvent): e is AccrualEvent => e.type === "accrual.created";
const scanOf = (id: string) => (e: RegisterEvent): e is ScanEvent => isScan(e) && e.data.id === id;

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

describe("guest events", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  const accrue = (cid: string, registerId?: string) =>
    w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount: 1, ...(registerId ? { registerId } : {}) });
  const accrualOf = (id: string) => (e: GuestEvent): e is Extract<GuestEvent, { type: "accrual.created" }> =>
    e.type === "accrual.created" && e.data.operation.id === id;

  it("delivers accrual.created to the guest with and without a register", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      await w.guest.client.guest.cards();
      const stream = listenGuest(w.guest);
      try {
        await settle();
        const withRegister = await accrue(cid, loc(w.a, 0).registerId);
        const withoutRegister = await accrue(cid);
        await stream.waitFor(accrualOf(withRegister.operation.id));
        const ev = await stream.waitFor(accrualOf(withoutRegister.operation.id));
        expect(ev.data).toMatchObject({ balance: 2, customer: { id: cid } });
      } finally {
        await stream.stop();
      }
    }));

  it("delivers only events of the guest's own Customers", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      const other = new Actor("other guest");
      const otherCid = await scanIn(w.a, other);
      await w.guest.client.guest.cards();
      const stream = listenGuest(w.guest);
      const otherStream = listenGuest(other);
      try {
        await settle();
        const r = await accrue(otherCid);
        await otherStream.waitFor(accrualOf(r.operation.id));
        await settle();
        expect(stream.events).toHaveLength(0);
      } finally {
        await Promise.all([stream.stop(), otherStream.stop()]);
      }
    }));

  it("delivers customer.pushReady to the guest", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      await w.guest.client.guest.cards();
      const stream = listenGuest(w.guest);
      try {
        await settle();
        await makePushReady(w.guest, w.a.businessId);
        const ev = await stream.waitFor(ofType("customer.pushReady"));
        expect(ev.data.customer).toMatchObject({ id: cid, pushReady: true });
      } finally {
        await stream.stop();
      }
    }));

  it("refuses callers without a device", async () => {
    const err = await protocolError(async () => {
      for await (const _ of new Actor("anonymous").client.guest.events()) break;
    });
    if (err.code === "NOT_IMPLEMENTED") return;
    expect(err).toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
  });
});
