import type { AccrualResult, GuestCard, ProgramConfig, RegisterEvent } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor,
  advance,
  listen,
  loc,
  makePushReady,
  notificationsOf,
  operationsOf,
  referralCode,
  referralProgram,
  refusal,
  scanIn,
  settle,
  skipIfNotImplemented,
  staff,
  waitForNotifications,
  world,
  type World,
} from "../support.ts";

const day = 86_400;
const withReferrals = { planA: { features: ["referrals"] } };

describe("referrals", () => {
  let w: World;
  const setup = async (program: ProgramConfig = referralProgram(), opts = withReferrals) => {
    w = await world(program, opts);
  };
  beforeEach(() => setup());

  const linkOf = (guest: Actor, customerId: string) => guest.client.guest.referralLink(customerId);
  /** The referrer scans and gets their Referral link; returns their Customer id and the code. */
  const referrer = async (guest = w.guest) => {
    const customerId = await scanIn(w.a, guest);
    const { code } = await linkOf(guest, customerId);
    return { customerId, code };
  };
  const accept = (guest: Actor, code: string) => guest.client.guest.acceptReferral({ code });
  /** A new guest accepts the code; returns the guest and the new Customer id. */
  const friend = async (code: string, name = "friend") => {
    const guest = new Actor(name);
    const out = await accept(guest, code);
    const card = out.cards.find((c) => c.business.id === w.a.businessId);
    if (!card) throw new Error("no card of business A after accept");
    return { guest, customerId: card.customer.id, card };
  };
  const accrue = (customerId: string, amount = 1, registerId?: string) =>
    w.ownerA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "stamps", amount, ...(registerId ? { registerId } : {}) });
  const stamps = async (customerId: string) => {
    const c = (await w.ownerA.client.entities.get("customer", customerId)) as { balances: Record<string, Record<string, number>> };
    return c.balances[w.a.programId]?.["stamps"] ?? 0;
  };
  const referralOps = async (customerId: string) => (await operationsOf(w.ownerA, customerId)).filter((o) => o.kind === "referral");
  const bonusesOf = (r: AccrualResult) => (r.bonuses ?? []).filter((o) => o.kind === "referral");
  /** Moves the clock; staff sessions do not outlive a long jump, so the Owner signs in again. */
  const later = async (seconds: number) => {
    await advance(seconds);
    w.ownerA = await staff("ownerA-later", w.a.businessId, "owner");
  };

  describe("program block", () => {
    it("checks the counter and keeps welcome plus the friend bonus below the cheapest reward", async (ctx) => {
      const patch = (referral: NonNullable<ProgramConfig["referral"]>) =>
        w.ownerA.client.entities.update("program", w.a.programId, { referral });
      expect(await refusal(ctx, () => patch({ counter: "nope", referrerBonus: 1, friendBonus: 1, maxPer30Days: 1 }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "referral.counter" },
      });
      expect(await refusal(ctx, () => patch({ counter: "stamps", referrerBonus: 1, friendBonus: 6, maxPer30Days: 1 }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "referral.friendBonus" },
      });
    });

    it("turns referrals off with null", async (ctx) => {
      const program = await skipIfNotImplemented(ctx, () => w.ownerA.client.entities.update("program", w.a.programId, { referral: null }));
      expect(program).not.toHaveProperty("referral");
    });

    it("shows the block to guests only while the plan has referrals", async () => {
      const shown = (await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode })).programs[0];
      expect(shown?.referral).toEqual({ counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 5 });
      await setup(referralProgram(), { planA: { features: [] } });
      const hidden = (await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode })).programs[0];
      expect(hidden).not.toHaveProperty("referral");
    });
  });

  describe("Referral link", () => {
    it("is stable and points to /invite?code=", async (ctx) => {
      const customerId = await scanIn(w.a, w.guest);
      const first = await skipIfNotImplemented(ctx, () => linkOf(w.guest, customerId));
      const second = await linkOf(w.guest, customerId);
      expect(second).toEqual(first);
      expect(new URL(first.url).pathname).toBe("/invite");
      expect(referralCode(first.url)).toBe(first.code);
    });

    it("is refused without the plan feature, without a referral program and for a foreign Customer", async (ctx) => {
      const own = await scanIn(w.a, w.guest);
      const stranger = new Actor("stranger");
      expect(await refusal(ctx, () => linkOf(stranger.with({}), own))).toMatchObject({ code: "UNAUTHENTICATED" });
      await scanIn(w.a, stranger);
      expect(await refusal(ctx, () => linkOf(stranger, own))).toMatchObject({ code: "NOT_FOUND" });

      await w.ownerA.client.entities.update("program", w.a.programId, { referral: null });
      expect(await refusal(ctx, () => linkOf(w.guest, own))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "customerId", reason: "noReferralProgram" },
      });

      await setup(referralProgram(), { planA: { features: [] } });
      const plain = await scanIn(w.a, w.guest);
      expect(await refusal(ctx, () => linkOf(w.guest, plain))).toMatchObject({ code: "FEATURE_NOT_IN_PLAN", details: { feature: "referrals" } });
    });
  });

  describe("accepting a Referral link", () => {
    it("creates the friend's card at once, without welcome Stamps, and marks it pending", async (ctx) => {
      await setup(referralProgram({}, { welcome: 1 }));
      const { code } = await referrer();
      const guest = new Actor("friend");
      const out = await skipIfNotImplemented(ctx, () => accept(guest, code));
      expect(guest.has("ncf_device")).toBe(true);
      expect(out.businessId).toBe(w.a.businessId);
      const card = out.cards.find((c) => c.business.id === w.a.businessId) as GuestCard;
      expect(card.referral).toEqual({ status: "pending" });
      expect(card.customer.balances[w.a.programId]?.["stamps"] ?? 0).toBe(0);
      expect((await operationsOf(w.ownerA, card.customer.id)).length).toBe(0);
      const cards = (await guest.client.guest.cards()).cards;
      expect(cards.find((c) => c.business.id === w.a.businessId)?.referral).toEqual({ status: "pending" });
    });

    it("refuses unknown codes, the guest's own link and guests who already have a card, in that order", async (ctx) => {
      const { code } = await referrer();
      const nobody = new Actor("nobody");
      expect(await refusal(ctx, () => accept(nobody, "ZZZZZZZZZZZZ"))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "code", reason: "unknown" },
      });
      expect(nobody.has("ncf_device")).toBe(false);
      expect(await refusal(ctx, () => accept(w.guest, code))).toMatchObject({ details: { field: "code", reason: "own" } });
      const regular = new Actor("regular");
      await scanIn(w.a, regular);
      expect(await refusal(ctx, () => accept(regular, code))).toMatchObject({ details: { field: "code", reason: "customer" } });
      const { guest: accepted } = await friend(code);
      expect(await refusal(ctx, () => accept(accepted, code))).toMatchObject({ details: { field: "code", reason: "customer" } });
    });

    it("refuses with `program` once no active program has referrals", async (ctx) => {
      const { code } = await referrer();
      await w.ownerA.client.entities.update("program", w.a.programId, { referral: null });
      const guest = new Actor("late");
      expect(await refusal(ctx, () => accept(guest, code))).toMatchObject({ details: { field: "code", reason: "program" } });
      expect(guest.has("ncf_device")).toBe(false);
    });

    it("lets a guest with cards elsewhere accept", async (ctx) => {
      const { code } = await referrer();
      const traveller = new Actor("traveller");
      await scanIn(w.b, traveller);
      const out = await skipIfNotImplemented(ctx, () => accept(traveller, code));
      expect(out.cards.map((c) => c.business.id).sort()).toEqual([w.a.businessId, w.b.businessId].sort());
    });

    it("returns the same answer and a device cookie when a lost answer is retried with the same Idempotency-Key", async (ctx) => {
      const { code } = await referrer();
      const key = `accept-referral-${crypto.randomUUID()}`;
      const first = await skipIfNotImplemented(ctx, () => accept(new Actor("lost", { idempotencyKey: key }), code));
      const retry = new Actor("retry", { idempotencyKey: key });
      const second = await accept(retry, code);
      expect(retry.has("ncf_device")).toBe(true);
      expect(second.businessId).toBe(first.businessId);
      expect(second.cards.map((c) => c.customer.id)).toEqual(first.cards.map((c) => c.customer.id));
      expect((await retry.client.guest.cards()).cards.map((c) => c.customer.id)).toEqual(first.cards.map((c) => c.customer.id));
    });
  });

  describe("bonuses with the friend's first staff accrual", () => {
    it("gives both their bonus as `referral` Operations and notifies the referrer", async (ctx) => {
      const r = await referrer();
      await makePushReady(w.guest, w.a.businessId);
      const f = await skipIfNotImplemented(ctx, () => friend(r.code));
      const result = await accrue(f.customerId);
      const bonuses = bonusesOf(result);
      expect(bonuses).toHaveLength(2);
      expect(bonuses.find((o) => o.customerId === f.customerId)).toMatchObject({ kind: "referral", amount: 1, counter: "stamps" });
      expect(bonuses.find((o) => o.customerId === r.customerId)).toMatchObject({ kind: "referral", amount: 2, counter: "stamps" });
      for (const op of bonuses) {
        expect(op).not.toHaveProperty("staffId");
        expect(op).not.toHaveProperty("registerId");
      }
      expect(await stamps(f.customerId)).toBe(2);
      expect(await stamps(r.customerId)).toBe(2);
      const [note] = await waitForNotifications(r.customerId, 1, "referral.rewarded");
      expect(note?.payload).toMatchObject({ kind: "referral.rewarded", businessId: w.a.businessId });
      expect(await notificationsOf(f.customerId, "referral.rewarded")).toHaveLength(0);
      const card = (await f.guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId);
      expect(card).not.toHaveProperty("referral");
    });

    it("gives nothing more with later accruals", async (ctx) => {
      const r = await referrer();
      const f = await skipIfNotImplemented(ctx, () => friend(r.code));
      await accrue(f.customerId);
      const second = await accrue(f.customerId);
      expect(bonusesOf(second)).toEqual([]);
      expect(await referralOps(r.customerId)).toHaveLength(1);
    });

    it("sends the friend's bonus to the register stream of the accrual", async (ctx) => {
      const r = await referrer();
      const f = await skipIfNotImplemented(ctx, () => friend(r.code));
      const registerId = loc(w.a, 0).registerId;
      const stream = listen(w.ownerA, registerId);
      await settle();
      try {
        await accrue(f.customerId, 1, registerId);
        const ev = await stream.waitFor((e: RegisterEvent): e is Extract<RegisterEvent, { type: "accrual.created" }> =>
          e.type === "accrual.created" && e.data.operation.kind === "referral");
        expect(ev.data.operation.customerId).toBe(f.customerId);
      } finally {
        await stream.stop();
      }
    });

    it("stops the referrer's bonuses at maxPer30Days in a rolling 30 days; the friend still gets theirs", async (ctx) => {
      await setup(referralProgram({ maxPer30Days: 1 }, { carryOver: true }));
      const r = await referrer();
      await makePushReady(w.guest, w.a.businessId);
      const first = await skipIfNotImplemented(ctx, () => friend(r.code, "first"));
      const second = await friend(r.code, "second");
      await accrue(first.customerId);
      const capped = await accrue(second.customerId);
      expect(bonusesOf(capped).map((o) => o.customerId)).toEqual([second.customerId]);
      expect(await referralOps(r.customerId)).toHaveLength(1);
      expect(await waitForNotifications(r.customerId, 1, "referral.rewarded")).toHaveLength(1);

      await later(31 * day);
      const third = await friend(r.code, "third");
      const again = await accrue(third.customerId);
      expect(bonusesOf(again).map((o) => o.customerId).sort()).toEqual([r.customerId, third.customerId].sort());
    });

    it("ends without bonuses when referrals are off at the first accrual, and stays ended", async (ctx) => {
      const r = await referrer();
      const f = await skipIfNotImplemented(ctx, () => friend(r.code));
      await w.ownerA.client.entities.update("program", w.a.programId, { referral: null });
      expect(bonusesOf(await accrue(f.customerId))).toEqual([]);
      await w.ownerA.client.entities.update("program", w.a.programId, { referral: { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 5 } });
      expect(bonusesOf(await accrue(f.customerId))).toEqual([]);
      expect(await referralOps(r.customerId)).toEqual([]);
      const card = (await f.guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId);
      expect(card).not.toHaveProperty("referral");
    });

    it("cuts a bonus to the room under the largest reward without carry-over", async (ctx) => {
      const r = await referrer();
      await accrue(r.customerId, 3);
      await accrue(r.customerId, 2);
      const f = await skipIfNotImplemented(ctx, () => friend(r.code));
      const result = await accrue(f.customerId);
      expect(bonusesOf(result).find((o) => o.customerId === r.customerId)).toMatchObject({ amount: 1 });
      expect(await stamps(r.customerId)).toBe(6);
    });

    it("gives only the friend's bonus when the referrer deleted their data, and the link stops working", async (ctx) => {
      const r = await referrer();
      const f = await skipIfNotImplemented(ctx, () => friend(r.code));
      await w.guest.client.guest.deleteData();
      const result = await accrue(f.customerId);
      expect(bonusesOf(result).map((o) => o.customerId)).toEqual([f.customerId]);
      expect(await refusal(ctx, () => accept(new Actor("after"), r.code))).toMatchObject({ details: { field: "code", reason: "unknown" } });
    });

    it("keeps referral bonuses out of the accrual limits", async (ctx) => {
      await setup(referralProgram({ referrerBonus: 5, friendBonus: 4 }, { maxPerOperation: 3, maxPerDay: 4, carryOver: true }));
      const r = await referrer();
      const f = await skipIfNotImplemented(ctx, () => friend(r.code));
      await accrue(f.customerId, 3);
      expect(await stamps(f.customerId)).toBe(7);
      await accrue(f.customerId, 1);
      expect(await refusal(ctx, () => accrue(f.customerId, 1))).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "maxPerDay" } });
    });
  });
});
