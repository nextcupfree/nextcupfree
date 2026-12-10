// Expiry: the whole balance of a counter expires after N days without a change (docs/protocol.md, «Баллы, чеки и сгорание»).
import { describe, expect, it } from "vitest";
import type { ProgramConfig } from "@nextcupfree/sdk";
import {
  type Actor, advance, balanceOf, exampleProgram, expiresAtOf, instant, lastNotification, makePushReady, operationsOf, pointsProgram, protocolError,
  scanIn, serverNow, skipIfNotImplemented, staff, waitForBalance, world,
} from "../support.ts";

const day = 86400;

// Staff sessions live 30 days on the server: after a long clock jump the
// helpers sign the Owner in again (`relog`).
async function setup(program: ProgramConfig = pointsProgram({ expireAfterDays: 30 })) {
  const w = await world(program);
  const cid = await scanIn(w.a, w.guest);
  const counter = Object.keys(program.counters)[0] ?? "points";
  let owner: Actor = w.ownerA;
  const s = {
    w,
    cid,
    owner: () => owner,
    relog: async () => {
      owner = await staff("ownerA", w.a.businessId, "owner");
    },
    accrue: (receiptAmount: number) => owner.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter, receiptAmount }),
    adjust: (amount: number) => owner.client.commands.operationAdjust({ customerId: cid, programId: w.a.programId, counter, amount, reason: "conformance" }),
    balance: () => balanceOf(owner, cid, w.a.programId, counter),
    expiresAt: () => expiresAtOf(owner, cid, w.a.programId, counter),
    operations: () => operationsOf(owner, cid),
    waitFor: (expected: number) => waitForBalance(owner, cid, w.a.programId, counter, expected),
  };
  return s;
}

/** Lets the background sweep run (it runs every second in test builds). */
const sweep = () => new Promise((r) => setTimeout(r, 2500));

describe("expiry", () => {
  it("tells when the balance expires and expires all of it then", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { w, accrue, balance, expiresAt, relog, waitFor, operations } = await setup();
      const r = await accrue(50000);
      const at = await expiresAt();
      expect(at).toBeDefined();
      expect(instant(at)).toBe(instant(r.operation.createdAt) + 30 * day * 1000);

      // A minute before the expiry (real time passes between the calls, so count from the server clock).
      await advance(Math.floor((instant(at) - (await serverNow()).getTime()) / 1000) - 60);
      await sweep();
      await relog();
      expect(await balance()).toBe(25);

      await advance(61);
      await waitFor(0);
      expect(await expiresAt()).toBeUndefined();
      const expiry = (await operations()).filter((o) => o.kind === "expiry");
      expect(expiry).toHaveLength(1);
      expect(expiry[0]).toMatchObject({ amount: -25, counter: "points", programId: w.a.programId });
      expect(expiry[0]?.staffId).toBeUndefined();
      expect(expiry[0]?.registerId).toBeUndefined();
      expect(instant(expiry[0]?.createdAt)).toBe(instant(at));
    }));

  it("moves the expiry with every change of the balance", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { accrue, balance, expiresAt, relog } = await setup();
      await accrue(50000);
      await advance(20 * day);
      const second = await accrue(50000);
      expect(instant(await expiresAt())).toBe(instant(second.operation.createdAt) + 30 * day * 1000);
      await advance(15 * day);
      await sweep();
      await relog();
      expect(await balance()).toBe(50);
    }));

  it("expires the old balance before an accrual after the expiry time", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { accrue, relog, operations } = await setup();
      const first = await accrue(50000);
      await advance(31 * day);
      await relog();
      const second = await accrue(20000);
      expect(second.balance).toBe(10);
      const expiries = (await operations()).filter((o) => o.kind === "expiry");
      expect(expiries).toHaveLength(1);
      const expiry = expiries[0];
      expect(expiry?.amount).toBe(-25);
      expect(instant(expiry?.createdAt)).toBe(instant(first.operation.createdAt) + 30 * day * 1000);
      expect(instant(expiry?.createdAt)).toBeLessThan(instant(second.operation.createdAt));
    }));

  it("never expires a counter without expireAfterDays or an empty balance", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const kept = await setup(pointsProgram());
      await kept.accrue(50000);
      expect(await kept.expiresAt()).toBeUndefined();
      await advance(800 * day);
      await sweep();
      await kept.relog();
      expect(await kept.balance()).toBe(25);
      expect((await kept.operations()).some((o) => o.kind === "expiry")).toBe(false);

      const empty = await setup();
      await empty.adjust(10);
      await empty.adjust(-10);
      expect(await empty.expiresAt()).toBeUndefined();
      await advance(60 * day);
      await sweep();
      await empty.relog();
      expect((await empty.operations()).some((o) => o.kind === "expiry")).toBe(false);
    }));

  it("refuses a confirmation after the balance expired", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { w, cid, adjust, relog, waitFor } = await setup();
      await adjust(300);
      await makePushReady(w.guest, w.a.businessId);
      await advance(30 * day - 60);
      const { redemption } = await w.cashierA.client.commands.redemptionRequest({ customerId: cid, programId: w.a.programId, rewardId: "reward-1" });
      const token = (await lastNotification(cid)).payload.confirmToken ?? "";
      await advance(61);
      const err = await protocolError(() => w.guest.client.guest.confirmRedemption(redemption.id, { token }));
      expect(err).toMatchObject({ code: "INSUFFICIENT_BALANCE" });
      await relog();
      await waitFor(0);
    }));

  it("works for Stamps too", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { w, cid, waitFor } = await setup(exampleProgram({ expireAfterDays: 7 }));
      await w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount: 3 });
      expect(await expiresAtOf(w.ownerA, cid, w.a.programId, "stamps")).toBeDefined();
      const card = (await w.guest.client.guest.cards()).cards[0];
      expect(card?.customer.balanceExpiresAt?.[w.a.programId]?.["stamps"]).toBeDefined();
      await advance(7 * day);
      await waitFor(0);
    }));
});
