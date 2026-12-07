import { beforeEach, describe, expect, it } from "vitest";
import { Actor, loc, protocolError, world, type World } from "../support.ts";

describe("Origin check", () => {
  let w: World;
  let customerId: string;
  beforeEach(async () => {
    w = await world();
    customerId = (await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode })).customer.id;
  });

  const accrue = (a: Actor) => a.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "stamps", amount: 1 });

  it("rejects a cookie-authenticated mutation without Origin", async () => {
    const err = await protocolError(() => accrue(w.ownerA.with({ origin: null })));
    expect(err).toMatchObject({ code: "FORBIDDEN", status: 403 });
  });

  it("rejects a foreign Origin", async () => {
    const err = await protocolError(() => accrue(w.ownerA.with({ origin: "https://evil.example" })));
    expect(err).toMatchObject({ code: "FORBIDDEN", status: 403 });
    const guestErr = await protocolError(() =>
      w.guest.with({ origin: "https://evil.example" }).client.guest.scan({ registerCode: loc(w.a, 0).registerCode }),
    );
    expect(guestErr).toMatchObject({ code: "FORBIDDEN" });
  });

  it("accepts the allowed Origin and reads without Origin", async () => {
    await expect(accrue(w.ownerA)).resolves.toMatchObject({ balance: 1 });
    await expect(w.ownerA.with({ origin: null }).client.registers.scans(loc(w.a, 0).registerId)).resolves.toBeDefined();
  });
});
