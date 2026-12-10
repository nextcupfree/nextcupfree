import { beforeEach, describe, expect, it } from "vitest";
import type { Redemption } from "@nextcupfree/sdk";
import {
  Actor, advance, exampleProgram, lastNotification, listen, listenGuest, loc, makePushReady, ofType, refusal, scanIn, settle,
  skipIfNotImplemented, world, type World,
} from "../support.ts";

// Reward "free-coffee" costs 6; one accrual may give all 6 Stamps.
const program = () => exampleProgram({ maxPerOperation: 6, maxPerDay: 50 });

describe("redemption", () => {
  let w: World;
  beforeEach(async () => {
    w = await world(program());
  });

  async function customerWith(stamps: number, pushReady = true, guest: Actor = w.guest): Promise<string> {
    const cid = await scanIn(w.a, guest);
    if (stamps > 0) await w.ownerA.client.commands.accrualCreate({ customerId: cid, programId: w.a.programId, counter: "stamps", amount: stamps });
    if (pushReady) await makePushReady(guest, w.a.businessId);
    return cid;
  }

  const requestFor = (cid: string, actor: Actor = w.ownerA, registerId?: string) =>
    actor.client.commands.redemptionRequest({ customerId: cid, programId: w.a.programId, rewardId: "free-coffee", ...(registerId ? { registerId } : {}) });

  const statusOf = async (id: string) => ((await w.ownerA.client.entities.get("redemption", id)) as Redemption).status;

  it("is requested by staff only", async (ctx) => {
    const cid = await customerWith(0, false);
    for (const actor of [w.guest, new Actor("anonymous")]) {
      expect(await refusal(ctx, () => requestFor(cid, actor))).toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    }
  });

  it("requires a push-ready Customer", async (ctx) => {
    const cid = await customerWith(6, false);
    expect(await refusal(ctx, () => requestFor(cid))).toMatchObject({ code: "PUSH_REQUIRED", status: 422 });
  });

  it("requires the reward cost on the counter", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(2);
      expect(await refusal(ctx, () => requestFor(cid))).toMatchObject({ code: "INSUFFICIENT_BALANCE", details: { balance: 2, cost: 6 } });
    }));

  it("changes counters only after the guest confirms", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(6);
      const reg = loc(w.a, 0).registerId;
      const register = listen(w.ownerA, reg);
      const guestStream = listenGuest(w.guest);
      try {
        await settle();
        const { redemption } = await requestFor(cid, w.cashierA, reg);
        expect(redemption).toMatchObject({ status: "pending", kind: "reward", customerId: cid, rewardId: "free-coffee", cost: 6, counter: "stamps", registerId: reg });
        expect(Date.parse(redemption.expiresAt) - Date.parse(redemption.requestedAt)).toBe(5 * 60 * 1000);
        await register.waitFor(ofType("redemption.requested"));
        await guestStream.waitFor(ofType("redemption.requested"));
        expect((await w.guest.client.guest.cards()).cards[0]?.customer.balances[w.a.programId]?.["stamps"]).toBe(6);

        const n = await lastNotification(cid);
        expect(n.payload).toMatchObject({ kind: "redemption.confirm", redemptionId: redemption.id, businessId: w.a.businessId });
        const token = n.payload.confirmToken ?? "";
        expect(token).not.toBe("");

        const confirmed = await w.guest.client.guest.confirmRedemption(redemption.id, { token });
        expect(confirmed.redemption).toMatchObject({ id: redemption.id, status: "confirmed" });
        expect(confirmed.redemption.operationId).toBeDefined();
        expect((await w.guest.client.guest.cards()).cards[0]?.customer.balances[w.a.programId]?.["stamps"]).toBe(0);
        const ev = await register.waitFor(ofType("redemption.confirmed"));
        expect(ev.data).toMatchObject({ balance: 0, redemption: { id: redemption.id, status: "confirmed" } });
        await guestStream.waitFor(ofType("redemption.confirmed"));

        const op = await w.ownerA.client.entities.get("operation", confirmed.redemption.operationId ?? "");
        expect(op).toMatchObject({ kind: "redemption", amount: -6, customerId: cid });
      } finally {
        await Promise.all([register.stop(), guestStream.stop()]);
      }
    }));

  it("accepts the confirmation token once and only from the notification", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(6);
      const { redemption } = await requestFor(cid);
      const token = (await lastNotification(cid)).payload.confirmToken ?? "";
      expect(await refusal(ctx, () => w.guest.client.guest.confirmRedemption(redemption.id, { token: "x".repeat(32) }))).toMatchObject({ code: "FORBIDDEN" });
      const stranger = new Actor("stranger");
      await scanIn(w.a, stranger);
      expect(await refusal(ctx, () => stranger.client.guest.confirmRedemption(redemption.id, { token }))).toMatchObject({ code: "NOT_FOUND" });
      await w.guest.client.guest.confirmRedemption(redemption.id, { token });
      expect(await refusal(ctx, () => w.guest.client.guest.confirmRedemption(redemption.id, { token }))).toMatchObject({ code: "VALIDATION_FAILED" });
    }));

  it("cancels the pending redemption when a new one is requested", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(6);
      const reg = loc(w.a, 0).registerId;
      const first = (await requestFor(cid, w.ownerA, reg)).redemption;
      const firstToken = (await lastNotification(cid)).payload.confirmToken ?? "";
      const register = listen(w.ownerA, reg);
      try {
        await settle();
        const second = (await requestFor(cid, w.ownerA, reg)).redemption;
        const ev = await register.waitFor((e): e is Extract<typeof e, { type: "redemption.expired" }> => e.type === "redemption.expired" && e.data.redemption.id === first.id);
        expect(ev.data.redemption.status).toBe("cancelled");
        expect(await statusOf(first.id)).toBe("cancelled");
        expect(await statusOf(second.id)).toBe("pending");
        expect(await refusal(ctx, () => w.guest.client.guest.confirmRedemption(first.id, { token: firstToken }))).toMatchObject({ code: "VALIDATION_FAILED" });
      } finally {
        await register.stop();
      }
    }));

  it("resends with a new token without extending the expiry", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(6);
      const { redemption } = await requestFor(cid);
      const oldToken = (await lastNotification(cid)).payload.confirmToken ?? "";
      await advance(60);
      const resent = await w.guest.client.commands.redemptionResend({ redemptionId: redemption.id });
      expect(resent.redemption.expiresAt).toBe(redemption.expiresAt);
      const byCashier = await w.cashierA.client.commands.redemptionResend({ redemptionId: redemption.id });
      expect(byCashier.redemption.status).toBe("pending");
      const newToken = (await lastNotification(cid)).payload.confirmToken ?? "";
      expect(newToken).not.toBe(oldToken);
      expect(await refusal(ctx, () => w.guest.client.guest.confirmRedemption(redemption.id, { token: oldToken }))).toMatchObject({ code: "FORBIDDEN" });
      await expect(w.guest.client.guest.confirmRedemption(redemption.id, { token: newToken })).resolves.toMatchObject({ redemption: { status: "confirmed" } });
      expect(await refusal(ctx, () => w.ownerB.client.commands.redemptionResend({ redemptionId: redemption.id }))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("is cancelled by staff only while pending", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(6);
      const { redemption } = await requestFor(cid);
      const token = (await lastNotification(cid)).payload.confirmToken ?? "";
      expect(await refusal(ctx, () => w.guest.client.commands.redemptionCancel({ redemptionId: redemption.id }))).toMatchObject({ code: "UNAUTHENTICATED" });
      const cancelled = await w.cashierA.client.commands.redemptionCancel({ redemptionId: redemption.id });
      expect(cancelled.redemption.status).toBe("cancelled");
      expect(await refusal(ctx, () => w.ownerA.client.commands.redemptionCancel({ redemptionId: redemption.id }))).toMatchObject({ code: "VALIDATION_FAILED" });
      expect(await refusal(ctx, () => w.guest.client.guest.confirmRedemption(redemption.id, { token }))).toMatchObject({ code: "VALIDATION_FAILED" });
      expect((await w.guest.client.guest.cards()).cards[0]?.customer.balances[w.a.programId]?.["stamps"]).toBe(6);
    }));

  it("expires after 5 minutes", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(6);
      const guestStream = listenGuest(w.guest);
      try {
        await settle();
        const { redemption } = await requestFor(cid);
        const token = (await lastNotification(cid)).payload.confirmToken ?? "";
        await advance(5 * 60 + 1);
        expect(await refusal(ctx, () => w.guest.client.guest.confirmRedemption(redemption.id, { token }))).toMatchObject({ code: "VALIDATION_FAILED" });
        expect(await statusOf(redemption.id)).toBe("expired");
        const ev = await guestStream.waitFor(ofType("redemption.expired"));
        expect(ev.data.redemption).toMatchObject({ id: redemption.id, status: "expired" });
      } finally {
        await guestStream.stop();
      }
    }));

  it("checks the balance again when the guest confirms", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(6);
      const { redemption } = await requestFor(cid);
      const token = (await lastNotification(cid)).payload.confirmToken ?? "";
      await w.ownerA.client.commands.operationAdjust({ customerId: cid, programId: w.a.programId, counter: "stamps", amount: -1, reason: "test" });
      expect(await refusal(ctx, () => w.guest.client.guest.confirmRedemption(redemption.id, { token }))).toMatchObject({ code: "INSUFFICIENT_BALANCE", status: 422 });
      expect(await statusOf(redemption.id)).toBe("pending");
    }));

  it("resends with a subscription alone after the consent is withdrawn", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(6);
      const { redemption } = await requestFor(cid);
      await w.guest.client.guest.withdrawConsent(w.a.businessId);
      const resent = await w.guest.client.commands.redemptionResend({ redemptionId: redemption.id });
      expect(resent.redemption.status).toBe("pending");
      expect((await lastNotification(cid)).payload.redemptionId).toBe(redemption.id);
    }));

  it("shows a Cashier only redemptions of Customers they serve", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const elsewhere = new Actor("elsewhere");
      const far = await scanIn(w.a, elsewhere, 1);
      await w.ownerA.client.commands.accrualCreate({ customerId: far, programId: w.a.programId, counter: "stamps", amount: 6 });
      await makePushReady(elsewhere, w.a.businessId);
      const hidden = (await requestFor(far)).redemption;
      const near = await customerWith(6);
      const shown = (await requestFor(near)).redemption;
      const ids = (await w.cashierA.client.entities.list("redemption")).items.map((r) => r.id);
      expect(ids).toContain(shown.id);
      expect(ids).not.toContain(hidden.id);
      expect((await w.ownerA.client.entities.list("redemption")).items.map((r) => r.id)).toEqual(expect.arrayContaining([shown.id, hidden.id]));
    }));

  it("isolates businesses", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await customerWith(6);
      expect(await refusal(ctx, () => requestFor(cid, w.ownerB))).toMatchObject({ code: "NOT_FOUND" });
      const { redemption } = await requestFor(cid);
      expect(await refusal(ctx, () => w.ownerB.client.commands.redemptionCancel({ redemptionId: redemption.id }))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => w.ownerB.client.entities.get("redemption", redemption.id))).toMatchObject({ code: "NOT_FOUND" });
    }));
});
