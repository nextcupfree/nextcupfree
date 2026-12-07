import { beforeEach, describe, expect, it } from "vitest";
import { Actor, advance, loc, protocolError, world, type World } from "../support.ts";

describe("register scan feed", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("lists scans of the last 30 minutes, newest first", async () => {
    const reg = loc(w.a, 0);
    const old = await w.guest.client.guest.scan({ registerCode: reg.registerCode });
    await advance(20 * 60);
    const other = new Actor("guest 2");
    const mid = await other.client.guest.scan({ registerCode: reg.registerCode });
    await advance(15 * 60);
    const last = await new Actor("guest 3").client.guest.scan({ registerCode: reg.registerCode });
    await new Actor("guest 4").client.guest.scan({ registerCode: loc(w.a, 1).registerCode });

    const feed = await w.ownerA.client.registers.scans(reg.registerId);
    expect(feed.items.map((s) => s.id)).toEqual([last.scan.id, mid.scan.id]);
    expect(feed.items.map((s) => s.id)).not.toContain(old.scan.id);
    expect(feed.items[0]?.customer.marker).toBe(last.customer.marker);

    const since = await w.ownerA.client.registers.scans(reg.registerId, { since: mid.scan.scannedAt });
    expect(since.items.map((s) => s.id)).toEqual([last.scan.id]);
  });

  it("requires a staff session", async () => {
    await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    const err = await protocolError(() => w.guest.client.registers.scans(loc(w.a, 0).registerId));
    expect(err).toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
  });

  it("isolates businesses", async () => {
    const err = await protocolError(() => w.ownerB.client.registers.scans(loc(w.a, 0).registerId));
    expect(err).toMatchObject({ code: "NOT_FOUND", status: 404 });
  });

  it("restricts a cashier to their locations", async () => {
    await expect(w.cashierA.client.registers.scans(loc(w.a, 0).registerId)).resolves.toMatchObject({ items: [] });
    const err = await protocolError(() => w.cashierA.client.registers.scans(loc(w.a, 1).registerId));
    expect(err).toMatchObject({ code: "FORBIDDEN", status: 403 });
  });
});
