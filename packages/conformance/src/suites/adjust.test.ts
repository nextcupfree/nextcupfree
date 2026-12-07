import { beforeEach, describe, expect, it } from "vitest";
import { exampleProgram, refusal, scanIn, skipIfNotImplemented, world, type World } from "../support.ts";

describe("operation.adjust", () => {
  let w: World;
  let cid: string;
  beforeEach(async () => {
    // At most 2 per operation and 3 per day; no carry-over beyond the reward cost.
    w = await world(exampleProgram({ maxPerOperation: 2, maxPerDay: 3, carryOver: false }));
    cid = await scanIn(w.a, w.guest);
  });

  const adjust = (amount: number, actor = w.ownerA) =>
    actor.client.commands.operationAdjust({ customerId: cid, programId: w.a.programId, counter: "stamps", amount, reason: "ошибка кассира" });

  it("is Owner only", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      expect(await refusal(ctx, () => adjust(1, w.cashierA))).toMatchObject({ code: "FORBIDDEN", status: 403 });
      expect(await refusal(ctx, () => adjust(1, w.guest))).toMatchObject({ code: "UNAUTHENTICATED" });
      expect(await refusal(ctx, () => adjust(1, w.ownerB))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("records an adjustment with its reason and ignores program limits", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const r = await adjust(20);
      expect(r.operation).toMatchObject({ kind: "adjustment", amount: 20, reason: "ошибка кассира", customerId: cid, counter: "stamps" });
      expect(r.balance).toBe(20);
      expect(await w.ownerA.client.entities.get("operation", r.operation.id)).toMatchObject({ kind: "adjustment", reason: "ошибка кассира" });
    }));

  it("may not make the balance negative", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await adjust(1);
      expect(await refusal(ctx, () => adjust(-2))).toMatchObject({ code: "INSUFFICIENT_BALANCE", status: 422 });
      const r = await adjust(-1);
      expect(r.balance).toBe(0);
    }));
});
