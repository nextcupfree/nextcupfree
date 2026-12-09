// Receipt accruals: units computed by the server from the receipt amount (docs/protocol.md, «Баллы, чеки и сгорание»).
import { describe, expect, it } from "vitest";
import type { AccrualCreateInput, ProgramConfig } from "@nextcupfree/sdk";
import { Actor, exampleProgram, pointsProgram, protocolError, query, scanIn, skipIfNotImplemented, world, type World } from "../support.ts";

async function setup(program: ProgramConfig = pointsProgram()) {
  const w = await world(program);
  const cid = await scanIn(w.a, w.guest);
  const input = (body: Partial<AccrualCreateInput>): AccrualCreateInput => ({ customerId: cid, programId: w.a.programId, counter: "points", ...body });
  return { w, cid, input };
}

describe("receipt accruals", () => {
  it("turn the receipt amount into units and keep the receipt on the Operation", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { w, cid, input } = await setup();
      // 5 % of 500.99 ₽ = 25.04 → 25
      const r = await w.cashierA.client.commands.accrualCreate(input({ receiptAmount: 50099 }));
      expect(r.balance).toBe(25);
      expect(r.operation).toMatchObject({ kind: "accrual", amount: 25, receiptAmount: 50099, customerId: cid, counter: "points" });
      expect(await w.ownerA.client.entities.get("operation", r.operation.id)).toMatchObject({ receiptAmount: 50099, amount: 25 });
    }));

  it("refuse a receipt that gives no units", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      // 10 % of 9.99 ₽ = 0.999 → 0
      const { w, input } = await setup(pointsProgram({ earn: { basisPoints: 1000 } }));
      const err = await protocolError(() => w.ownerA.client.commands.accrualCreate(input({ receiptAmount: 999 })));
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "receiptAmount", reason: "tooSmall" } });
      await expect(w.ownerA.client.commands.accrualCreate(input({ receiptAmount: 1000 }))).resolves.toMatchObject({ balance: 1 });
    }));

  it("need the earn rule on the counter", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await world(exampleProgram({ carryOver: true }));
      const cid = await scanIn(w.a, w.guest);
      const err = await protocolError(() =>
        w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", receiptAmount: 50000 }),
      );
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "receiptAmount", reason: "noEarnRule" } });
    }));

  it.for([
    { name: "both amount and receiptAmount", body: { amount: 3, receiptAmount: 50000 } },
    { name: "neither", body: {} },
  ])("refuse $name", ({ body }, ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { w, input } = await setup();
      const err = await protocolError(() => w.ownerA.client.commands.accrualCreate(input(body)));
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "amount" } });
    }),
  );

  it("apply the counter limits to the computed units", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { w, input } = await setup(pointsProgram({ maxPerOperation: 10 }));
      const err = await protocolError(() => w.ownerA.client.commands.accrualCreate(input({ receiptAmount: 50000 })));
      expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "maxPerOperation", allowed: 10 } });
    }));

  it("leave plain unit accruals on an earn counter as they are", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { w, input } = await setup();
      const r = await w.ownerA.client.commands.accrualCreate(input({ amount: 50 }));
      expect(r.balance).toBe(50);
      expect(r.operation.receiptAmount).toBeUndefined();
    }));

  it("are idempotent by key and body, the receipt amount included", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { w, input } = await setup();
      const keyed = w.ownerA.with({ idempotencyKey: `receipt-${crypto.randomUUID()}` });
      const first = await keyed.client.commands.accrualCreate(input({ receiptAmount: 50000 }));
      const again = await keyed.client.commands.accrualCreate(input({ receiptAmount: 50000 }));
      expect(again.operation.id).toBe(first.operation.id);
      expect(again.balance).toBe(25);
      const other = await protocolError(() => keyed.client.commands.accrualCreate(input({ receiptAmount: 60000 })));
      expect(other.code).toBe("VALIDATION_FAILED");
    }));

  it("show the receipt amount in the operations dataset", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { w, input } = await setup();
      await w.ownerA.client.commands.accrualCreate(input({ receiptAmount: 50000 }));
      await w.ownerA.client.commands.accrualCreate(input({ receiptAmount: 30000 }));
      await w.ownerA.client.commands.accrualCreate(input({ amount: 5 }));
      const r = await query(w.ownerA, {
        dataset: "operations",
        measures: ["count", "sum:receiptAmount", "avg:receiptAmount"],
        filters: [{ field: "kind", op: "eq", value: "accrual" }],
      });
      expect(r.rows).toEqual([[3, 80000, 40000]]);
    }));

  it("are refused to a guest", async () => {
    const { input } = await setup();
    const err = await protocolError(() => new Actor("anonymous").client.commands.accrualCreate(input({ receiptAmount: 50000 })));
    expect(err.code).toBe("UNAUTHENTICATED");
  });
});

describe("points program options", () => {
  const update = (w: World, counters: ProgramConfig["counters"]) => w.ownerA.client.entities.update("program", w.a.programId, { counters });

  it.for([
    { name: "earn", counter: { earn: { basisPoints: 500 } } },
    { name: "spend", counter: { spend: { maxPercent: 30 } } },
  ])("need carryOver for $name", ({ counter }, ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await world(pointsProgram());
      const err = await protocolError(() => update(w, { points: { carryOver: false, ...counter } }));
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "counters.points.carryOver" } });
    }),
  );

  it("are saved and returned as they are", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await world(pointsProgram());
      await update(w, { points: { carryOver: true, earn: { basisPoints: 250 }, spend: { maxPercent: 50 }, expireAfterDays: 90 } });
      expect(await w.ownerA.client.entities.get("program", w.a.programId)).toMatchObject({
        counters: { points: { carryOver: true, earn: { basisPoints: 250 }, spend: { maxPercent: 50 }, expireAfterDays: 90 } },
      });
    }));

  it.for([
    { name: "basisPoints 0", counter: { carryOver: true, earn: { basisPoints: 0 } } },
    { name: "maxPercent 101", counter: { carryOver: true, spend: { maxPercent: 101 } } },
    { name: "expireAfterDays 6", counter: { carryOver: true, expireAfterDays: 6 } },
    { name: "expireAfterDays 731", counter: { carryOver: true, expireAfterDays: 731 } },
  ])("refuse $name", ({ counter }, ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await world(pointsProgram());
      const err = await protocolError(() => update(w, { points: counter }));
      expect(err.code).toBe("VALIDATION_FAILED");
    }),
  );
});
