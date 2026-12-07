import { describe, expect, it } from "vitest";
import type { AccrualCreateInput } from "@nextcupfree/sdk";
import { exampleProgram, loc, protocolError, world, type World } from "../support.ts";

// Carry-over: with `carryOver: false` (default) the balance may not exceed the
// most expensive reward (6 in the example program). Rejected, never truncated.

async function setup(overrides: Parameters<typeof exampleProgram>[0]) {
  const w = await world(exampleProgram({ maxPerDay: 20, ...overrides }));
  const r = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
  const accrue = (amount: number) => w.ownerA.client.commands.accrualCreate(input(w, r.customer.id, amount));
  return { w, accrue };
}

function input(w: World, customerId: string, amount: number): AccrualCreateInput {
  return { customerId, programId: w.a.programId, counter: "stamps", amount };
}

describe("carry-over", () => {
  it("is off by default: rejects an accrual above the reward cost with allowed units", async () => {
    const { accrue } = await setup({});
    await accrue(3);
    await accrue(2);
    const err = await protocolError(() => accrue(3));
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", status: 422, details: { limit: "carryOver", allowed: 1 } });
    await expect(accrue(1)).resolves.toMatchObject({ balance: 6 });
    const full = await protocolError(() => accrue(1));
    expect(full.details).toMatchObject({ limit: "carryOver", allowed: 0 });
  });

  it("allows accruing beyond the reward cost when on", async () => {
    const { accrue } = await setup({ carryOver: true });
    await accrue(3);
    await accrue(3);
    await expect(accrue(3)).resolves.toMatchObject({ balance: 9 });
  });

  it("counts welcome Stamps toward the cap", async () => {
    const { accrue } = await setup({ welcome: 2 });
    await expect(accrue(3)).resolves.toMatchObject({ balance: 5 });
    const err = await protocolError(() => accrue(3));
    expect(err.details).toMatchObject({ limit: "carryOver", allowed: 1 });
  });

  it("checks maxPerOperation before carryOver", async () => {
    const { accrue } = await setup({});
    await accrue(3);
    await accrue(3);
    const err = await protocolError(() => accrue(4));
    expect(err.details).toMatchObject({ limit: "maxPerOperation" });
  });
});
