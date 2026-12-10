// Points discount: a Redemption without a Reward that pays part of a receipt (docs/protocol.md, «Баллы, чеки и сгорание»).
import { beforeEach, describe, expect, it } from "vitest";
import type { DiscountRedemptionInput, ProgramConfig, Redemption } from "@nextcupfree/sdk";
import {
  Actor, balanceOf, lastNotification, makePushReady, pointsProgram, protocolError, query, scanIn, skipIfNotImplemented, world, type World,
} from "../support.ts";

describe("points discount", () => {
  let w: World;
  const setup = async (program: ProgramConfig = pointsProgram()) => {
    w = await world(program);
  };
  beforeEach(async () => {
    await setup();
  });

  /** A Customer of business A with `points` on the card, Push-ready unless told otherwise. */
  async function customerWith(points: number, pushReady = true, guest: Actor = w.guest): Promise<string> {
    const cid = await scanIn(w.a, guest);
    if (points > 0) await w.ownerA.client.commands.operationAdjust({ customerId: cid, programId: w.a.programId, counter: "points", amount: points, reason: "conformance" });
    if (pushReady) await makePushReady(guest, w.a.businessId);
    return cid;
  }

  const discount = (cid: string, amount: number, receiptAmount: number, extra: Partial<DiscountRedemptionInput> = {}) =>
    w.cashierA.client.commands.redemptionRequest({ customerId: cid, programId: w.a.programId, counter: "points", amount, receiptAmount, ...extra });

  it("writes points off after the guest confirms and keeps the receipt", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(500);
      // 30 % of 800 ₽ = 240 ₽
      const { redemption } = await discount(cid, 240, 80000);
      expect(redemption).toMatchObject({ kind: "discount", status: "pending", counter: "points", cost: 240, receiptAmount: 80000, customerId: cid });
      expect(redemption).not.toHaveProperty("rewardId");
      expect(await balanceOf(w.ownerA, cid, w.a.programId, "points")).toBe(500);

      const n = await lastNotification(cid);
      expect(n.payload).toMatchObject({ kind: "redemption.confirm", redemptionId: redemption.id });
      const confirmed = await w.guest.client.guest.confirmRedemption(redemption.id, { token: n.payload.confirmToken ?? "" });
      expect(confirmed.redemption).toMatchObject({ kind: "discount", status: "confirmed" });
      expect(await balanceOf(w.ownerA, cid, w.a.programId, "points")).toBe(260);
      const op = await w.ownerA.client.entities.get("operation", confirmed.redemption.operationId ?? "");
      expect(op).toMatchObject({ kind: "redemption", amount: -240, receiptAmount: 80000, counter: "points" });
      expect((await w.ownerA.client.entities.get("redemption", redemption.id)) as Redemption).toMatchObject({ kind: "discount", receiptAmount: 80000 });
    }));

  it("refuses more than the share of the receipt and tells what is allowed", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(500);
      const err = await protocolError(() => discount(cid, 241, 80000));
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "amount", reason: "overMaxPercent", allowed: 240 } });
      // 30 % of 9.99 ₽ = 2.997 → 2
      const small = await protocolError(() => discount(cid, 3, 999));
      expect(small.details).toMatchObject({ reason: "overMaxPercent", allowed: 2 });
    }));

  it("needs the points on the balance", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(100);
      const err = await protocolError(() => discount(cid, 200, 80000));
      expect(err).toMatchObject({ code: "INSUFFICIENT_BALANCE", details: { balance: 100, cost: 200 } });
    }));

  it("needs a push-ready Customer", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(500, false);
      expect(await protocolError(() => discount(cid, 100, 80000))).toMatchObject({ code: "PUSH_REQUIRED" });
    }));

  it("needs the spend rule on an existing counter", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await setup({ ...pointsProgram(), counters: { points: { carryOver: true, earn: { basisPoints: 500 } } } });
      const cid = await customerWith(500);
      expect(await protocolError(() => discount(cid, 100, 80000))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "counter", reason: "noSpendRule" } });
      expect(await protocolError(() => discount(cid, 100, 80000, { counter: "nope" }))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "counter" } });
    }));

  it.for([
    { name: "a reward and a discount at once", extra: { rewardId: "reward-1" } },
    { name: "a discount without the receipt", extra: { receiptAmount: undefined } },
  ])("refuses $name", ({ extra }, ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(500);
      const body = JSON.parse(JSON.stringify({ customerId: cid, programId: w.a.programId, counter: "points", amount: 100, receiptAmount: 80000, ...extra })) as DiscountRedemptionInput;
      expect(await protocolError(() => w.cashierA.client.commands.redemptionRequest(body))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "rewardId" } });
    }),
  );

  it("shares the one pending Redemption with Rewards", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(500);
      const reward = (await w.cashierA.client.commands.redemptionRequest({ customerId: cid, programId: w.a.programId, rewardId: "reward-1" })).redemption;
      expect(reward).toMatchObject({ kind: "reward", rewardId: "reward-1", cost: 150 });
      await discount(cid, 100, 80000);
      expect(((await w.ownerA.client.entities.get("redemption", reward.id)) as Redemption).status).toBe("cancelled");
    }));

  it("is counted by kind with the receipt in the redemptions dataset", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(500);
      const { redemption } = await discount(cid, 240, 80000);
      await w.guest.client.guest.confirmRedemption(redemption.id, { token: (await lastNotification(cid)).payload.confirmToken ?? "" });
      const r = await query(w.ownerA, {
        dataset: "redemptions",
        measures: ["count", "sum:cost", "sum:receiptAmount"],
        dimensions: ["kind"],
        filters: [{ field: "status", op: "eq", value: "confirmed" }],
      });
      expect(r.rows).toEqual([["discount", 1, 240, 80000]]);
    }));
});
