import { beforeEach, describe, expect, it } from "vitest";
import type { AccrualCreateInput } from "@nextcupfree/sdk";
import { Actor, advance, exampleProgram, loc, protocolError, staff, world, type World } from "../support.ts";

async function customerOf(w: World, guest: Actor = w.guest): Promise<string> {
  return (await guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode })).customer.id;
}

function input(w: World, customerId: string, amount = 1): AccrualCreateInput {
  return { customerId, programId: w.a.programId, counter: "stamps", amount };
}

describe("accrual.create", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("accrues for staff and updates the balance", async () => {
    const cid = await customerOf(w);
    const r = await w.ownerA.client.commands.accrualCreate({ ...input(w, cid, 2), registerId: loc(w.a, 0).registerId });
    expect(r.balance).toBe(2);
    expect(r.operation).toMatchObject({ kind: "accrual", amount: 2, customerId: cid, programId: w.a.programId, counter: "stamps", registerId: loc(w.a, 0).registerId });
    const again = await w.cashierA.client.commands.accrualCreate(input(w, cid, 1));
    expect(again.balance).toBe(3);
    const card = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    expect(card.customer.balances[w.a.programId]?.["stamps"]).toBe(3);
  });

  it("refuses guests and anonymous callers", async () => {
    const cid = await customerOf(w);
    for (const actor of [w.guest, new Actor("anonymous")]) {
      const err = await protocolError(() => actor.client.commands.accrualCreate(input(w, cid)));
      expect(err).toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    }
  });

  it("isolates businesses", async () => {
    const cid = await customerOf(w);
    const err = await protocolError(() => w.ownerB.client.commands.accrualCreate(input(w, cid)));
    expect(err).toMatchObject({ code: "NOT_FOUND", status: 404 });
    const foreignRegister = await protocolError(() =>
      w.ownerA.client.commands.accrualCreate({ ...input(w, cid), registerId: loc(w.b, 0).registerId }),
    );
    expect(foreignRegister).toMatchObject({ code: "NOT_FOUND" });
    const card = await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
    expect(card.customer.balances).toEqual({});
  });

  it("restricts a cashier to registers of their locations", async () => {
    const cid = await customerOf(w);
    const err = await protocolError(() =>
      w.cashierA.client.commands.accrualCreate({ ...input(w, cid), registerId: loc(w.a, 1).registerId }),
    );
    expect(err).toMatchObject({ code: "FORBIDDEN", status: 403 });
  });

  it("validates the amount", async () => {
    const cid = await customerOf(w);
    const err = await protocolError(() => w.ownerA.client.commands.accrualCreate(input(w, cid, 0)));
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", status: 400 });
  });

  it("enforces maxPerOperation", async () => {
    const cid = await customerOf(w);
    const err = await protocolError(() => w.ownerA.client.commands.accrualCreate(input(w, cid, 4)));
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", status: 422, details: { limit: "maxPerOperation", allowed: 3 } });
  });

  it("enforces maxPerDay over a rolling 24 hours", async () => {
    w = await world(exampleProgram({ carryOver: true })); // the balance reaches 8, above the reward cost
    const cid = await customerOf(w);
    await w.ownerA.client.commands.accrualCreate(input(w, cid, 3));
    await advance(3600);
    await w.ownerA.client.commands.accrualCreate(input(w, cid, 2));
    const err = await protocolError(() => w.ownerA.client.commands.accrualCreate(input(w, cid, 1)));
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "maxPerDay", allowed: 0 } });
    expect(err.details["retryAfterSeconds"]).toBeGreaterThan(0);
    await advance(23 * 3600 + 1);
    await expect(w.ownerA.client.commands.accrualCreate(input(w, cid, 3))).resolves.toMatchObject({ balance: 8 });
  });

  it("enforces cooldownMinutes", async () => {
    w = await world(exampleProgram({ cooldownMinutes: 10 }));
    const cid = await customerOf(w);
    await w.ownerA.client.commands.accrualCreate(input(w, cid));
    await advance(4 * 60);
    const err = await protocolError(() => w.ownerA.client.commands.accrualCreate(input(w, cid)));
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "cooldownMinutes" } });
    expect(err.details["retryAfterSeconds"]).toBe(360);
    await advance(6 * 60);
    await expect(w.ownerA.client.commands.accrualCreate(input(w, cid))).resolves.toMatchObject({ balance: 2 });
  });

  it("returns the stored response for a retry with the same Idempotency-Key", async () => {
    const cid = await customerOf(w);
    const retrying = w.ownerA.with({ idempotencyKey: "conformance-retry-1" });
    const first = await retrying.client.commands.accrualCreate(input(w, cid));
    const second = await retrying.client.commands.accrualCreate(input(w, cid));
    expect(second).toEqual(first);
    const err = await protocolError(() => retrying.client.commands.accrualCreate(input(w, cid, 2)));
    expect(err).toMatchObject({ code: "VALIDATION_FAILED" });
    const fresh = await w.ownerA.client.commands.accrualCreate(input(w, cid));
    expect(fresh.balance).toBe(2);
  });

  it("keeps limits under 20 concurrent accruals", async () => {
    w = await world(exampleProgram({ maxPerOperation: 1, maxPerDay: 10, carryOver: true }));
    const cid = await customerOf(w);
    const second = await staff("ownerA2", w.a.businessId, "owner");
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => (i % 2 ? w.ownerA : second).client.commands.accrualCreate(input(w, cid))),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const rejected = results.flatMap((r) => (r.status === "rejected" ? [r.reason as { code?: string }] : []));
    expect(ok).toHaveLength(10);
    expect(rejected.every((e) => e.code === "LIMIT_EXCEEDED")).toBe(true);
    const balances = ok.map((r) => (r as PromiseFulfilledResult<{ balance: number }>).value.balance).sort((x, y) => x - y);
    expect(balances).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});
