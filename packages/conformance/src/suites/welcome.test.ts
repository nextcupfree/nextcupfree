import { describe, expect, it } from "vitest";
import type { RegisterEvent } from "@nextcupfree/sdk";
import { Actor, admin, advance, exampleProgram, listen, loc, protocolError, settle, world } from "../support.ts";

// Welcome Stamps (ADR-0009): granted by the server to a new Customer on the first scan.

const stamps = (balances: Record<string, Record<string, number>>, programId: string) => balances[programId]?.["stamps"];

describe("welcome Stamps", () => {
  it("are granted once to a new customer on the first scan", async () => {
    const w = await world(exampleProgram({ welcome: 1 }));
    const first = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    expect(stamps(first.customer.balances, w.a.programId)).toBe(1);
    await advance(61);
    const again = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    const otherRegister = await w.guest.client.guest.scan({ registerCode: loc(w.a, 1).registerCode });
    expect(again.customer.id).toBe(first.customer.id);
    expect(stamps(again.customer.balances, w.a.programId)).toBe(1);
    expect(stamps(otherRegister.customer.balances, w.a.programId)).toBe(1);
  });

  it("are granted per customer: a new business, a new guest", async () => {
    const w = await world(exampleProgram({ welcome: 2 }));
    await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    const inB = await w.guest.client.guest.scan({ registerCode: loc(w.b, 0).registerCode });
    const other = await new Actor("other guest").client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    expect(stamps(inB.customer.balances, w.b.programId)).toBe(2);
    expect(stamps(other.customer.balances, w.a.programId)).toBe(2);
  });

  it("are off when welcome is 0 or absent", async () => {
    for (const program of [exampleProgram({ welcome: 0 }), exampleProgram()]) {
      const w = await world(program);
      const r = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
      expect(stamps(r.customer.balances, w.a.programId) ?? 0).toBe(0);
    }
  });

  it("show in the scan.created balance of the register feed", async () => {
    const w = await world(exampleProgram({ welcome: 1 }));
    const reg = loc(w.a, 0);
    const l = listen(w.ownerA, reg.registerId);
    try {
      await settle();
      const r = await w.guest.client.guest.scan({ registerCode: reg.registerCode });
      const ev = await l.waitFor((e: RegisterEvent): e is Extract<RegisterEvent, { type: "scan.created" }> =>
        e.type === "scan.created" && e.data.id === r.scan.id);
      expect(stamps(ev.data.customer.balances, w.a.programId)).toBe(1);
    } finally {
      await l.stop();
    }
    const feed = await w.ownerA.client.registers.scans(reg.registerId);
    expect(stamps(feed.items[0]?.customer.balances ?? {}, w.a.programId)).toBe(1);
  });

  it("do not count toward cooldownMinutes or maxPerDay", async () => {
    const w = await world(exampleProgram({ welcome: 1, cooldownMinutes: 10, maxPerDay: 3 }));
    const r = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    const acc = await w.ownerA.client.commands.accrualCreate({ customerId: r.customer.id, programId: w.a.programId, counter: "stamps", amount: 3 });
    expect(acc.balance).toBe(4);
  });

  it("must be below the cheapest reward", async () => {
    await admin.client.testSupport.reset();
    const err = await protocolError(() => admin.client.testSupport.createBusiness({ program: exampleProgram({ welcome: 6 }) }));
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "program.counters.stamps.welcome" } });
  });
});
