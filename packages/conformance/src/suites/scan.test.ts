import { beforeEach, describe, expect, it } from "vitest";
import { Actor, advance, loc, protocolError, world, type World } from "../support.ts";

const marker = /^\S+ [1-9]\d$/u;

describe("guest scan", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("creates a customer with a marker and sets the device cookie", async () => {
    const r = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    expect(w.guest.has("ncf_device")).toBe(true);
    expect(r.customer.marker).toMatch(marker);
    expect(r.scan.marker).toBe(r.customer.marker);
    expect(r.scan.registerId).toBe(loc(w.a, 0).registerId);
    expect(r.scan.customerId).toBe(r.customer.id);
    expect(r.business.id).toBe(w.a.businessId);
    expect(r.programs.map((p) => p.id)).toContain(w.a.programId);
    expect(r.customer.pushReady).toBe(false);
  });

  it("never accrues without a welcome Stamp", async () => {
    await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    const r = await w.guest.client.guest.scan({ registerCode: loc(w.a, 1).registerCode });
    expect(r.customer.balances).toEqual({});
  });

  it("deduplicates a repeat scan within 60 seconds", async () => {
    const code = loc(w.a, 0).registerCode;
    const first = await w.guest.client.guest.scan({ registerCode: code });
    await advance(30);
    const second = await w.guest.client.guest.scan({ registerCode: code });
    expect(second.scan.id).toBe(first.scan.id);
    expect(Date.parse(second.scan.scannedAt)).toBeGreaterThan(Date.parse(first.scan.scannedAt));
    expect(second.customer.id).toBe(first.customer.id);
    expect(second.customer.marker).toBe(first.customer.marker);
    await advance(61);
    const third = await w.guest.client.guest.scan({ registerCode: code });
    expect(third.scan.id).not.toBe(first.scan.id);
  });

  it("rejects an unknown register code", async () => {
    const err = await protocolError(() => new Actor("stranger").client.guest.scan({ registerCode: "zzzzzzzzzz" }));
    expect(err).toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("gives one guest different customer ids in different businesses", async () => {
    const inA = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    const inB = await w.guest.client.guest.scan({ registerCode: loc(w.b, 0).registerCode });
    expect(inA.customer.id).not.toBe(inB.customer.id);
    expect(inB.business.id).toBe(w.b.businessId);
  });

  it("keeps the customer across scans of one device", async () => {
    const one = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    const two = await w.guest.client.guest.scan({ registerCode: loc(w.a, 1).registerCode });
    expect(two.customer.id).toBe(one.customer.id);
    const other = await new Actor("other guest").client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    expect(other.customer.id).not.toBe(one.customer.id);
  });
});
