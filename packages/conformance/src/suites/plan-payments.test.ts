// Plan offers, Plan payments and the Paid period (docs/protocol.md, «Оплата тарифа»).
import { beforeEach, describe, expect, it } from "vitest";
import type { PlanOffer, PlanPayment, Schemas } from "@nextcupfree/sdk";
import { Actor, admin, advance, exampleProgram, refusal, serverNow, skipIfNotImplemented, staff, world, type World, type WorldOptions } from "../support.ts";

type Business = Schemas["Business"];

const day = 86400;
const dayMs = day * 1000;
const paidFeatures = ["branding", "broadcasts", "broadcasts.scheduled", "broadcasts.segments", "export", "reminders", "reports.builder"];

describe("plan payments", () => {
  let w: World;
  let offers: PlanOffer[];
  /** The shortest and the longest Plan offer of `/meta`. */
  let short: PlanOffer;
  let long: PlanOffer;

  const setup = async (opts: WorldOptions = {}) => {
    w = await world(exampleProgram(), opts);
  };
  beforeEach(async (ctx) => {
    await setup();
    offers = (await admin.client.meta()).planOffers ?? [];
    if (offers.length === 0) ctx.skip("online payment is off on this server: /meta has no planOffers");
    const byDays = [...offers].sort((x, y) => x.days - y.days);
    short = byDays[0] as PlanOffer;
    long = byDays[byDays.length - 1] as PlanOffer;
  });

  const businessOf = async (actor: Actor = w.ownerA): Promise<Business> => (await actor.client.auth.session()).business;
  const create = (offerId: string, actor: Actor = w.ownerA) => actor.client.commands.createPlanPayment({ offerId });
  const settle = (id: string, result: "succeeded" | "canceled") => admin.client.testSupport.settlePlanPayment(id, result);
  const get = async (id: string, actor: Actor = w.ownerA) => (await actor.client.entities.get("plan-payment", id)) as PlanPayment;
  /** Pays for an offer and lets the provider confirm it. */
  const pay = async (offer: PlanOffer = short, actor: Actor = w.ownerA) => settle((await create(offer.id, actor)).id, "succeeded");
  /** Moves the clock; a staff session does not outlive a long jump, so the Owner signs in again. */
  const later = async (seconds: number) => {
    await advance(seconds);
    w.ownerA = await staff("ownerA-later", w.a.businessId, "owner");
  };
  const at = (value: string | undefined) => Date.parse(value ?? "");

  describe("offers", () => {
    it("are listed in /meta with days and a price in kopecks", () => {
      expect(new Set(offers.map((o) => o.id)).size).toBe(offers.length);
      for (const offer of offers) {
        expect(offer.days).toBeGreaterThanOrEqual(1);
        expect(Number.isInteger(offer.price.amount) && offer.price.amount >= 1).toBe(true);
        expect(offer.price.currency).toBe("RUB");
      }
    });
  });

  describe("create", () => {
    it("starts a pending Plan payment with the offer terms and a confirmation URL; the plan does not change yet", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { staff: owner } = await w.ownerA.client.auth.session();
        const payment = await create(short.id);
        expect(payment).toMatchObject({ offerId: short.id, days: short.days, price: short.price, status: "pending", staffId: owner.id });
        expect(typeof payment.confirmationUrl).toBe("string");
        expect(payment.confirmationUrl?.length).toBeGreaterThan(0);
        expect(payment).not.toHaveProperty("paidFrom");
        expect(payment).not.toHaveProperty("paidUntil");
        expect(await get(payment.id)).toEqual(payment);
        const b = await businessOf();
        expect(b.plan.id).toBe("free");
        expect(b.paidPeriod).toEqual({ status: "none" });
        expect(b.trial).toEqual({ status: "available" });
      }));

    it("shows no Paid period on a new business, to the Owner and the Cashier", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect((await businessOf()).paidPeriod).toEqual({ status: "none" });
        expect((await businessOf(w.cashierA)).paidPeriod).toEqual({ status: "none" });
      }));

    it("is for the Owner only; Plan payments are Owner-only and read-only", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect(await refusal(ctx, () => create(short.id, w.cashierA))).toMatchObject({ code: "FORBIDDEN", status: 403 });
        const payment = await create(short.id);
        expect(await refusal(ctx, () => w.cashierA.client.entities.list("plan-payment"))).toMatchObject({ code: "FORBIDDEN" });
        expect(await refusal(ctx, () => w.cashierA.client.entities.get("plan-payment", payment.id))).toMatchObject({ code: "FORBIDDEN" });
        expect(await refusal(ctx, () => w.ownerB.client.entities.get("plan-payment", payment.id))).toMatchObject({ code: "NOT_FOUND" });
        expect((await w.ownerB.client.entities.list("plan-payment")).items).toHaveLength(0);
        expect(await refusal(ctx, () => w.ownerA.client.entities.create("plan-payment", { attrs: {} } as never))).toMatchObject({ code: "FORBIDDEN" });
        expect(await refusal(ctx, () => w.ownerA.client.entities.update("plan-payment", payment.id, { days: 999 } as never))).toMatchObject({
          code: "FORBIDDEN",
        });
        expect(await refusal(ctx, () => w.ownerA.client.entities.delete("plan-payment", payment.id))).toMatchObject({ code: "FORBIDDEN" });
        expect(await get(payment.id)).toMatchObject({ days: short.days, status: "pending" });
      }));

    it("refuses an unknown offer", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect(await refusal(ctx, () => create("no-such-offer"))).toMatchObject({
          code: "VALIDATION_FAILED",
          status: 400,
          details: { field: "offerId", reason: "unknown" },
        });
        expect((await w.ownerA.client.entities.list("plan-payment")).items).toHaveLength(0);
      }));

    it("refuses a plan assigned by the operator", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup({ planA: { id: "paid", features: ["broadcasts"] } });
        expect(await refusal(ctx, () => create(short.id))).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "plan", reason: "operatorPlan" },
        });
        expect(await businessOf()).toMatchObject({ plan: { id: "paid", features: ["broadcasts"] }, paidPeriod: { status: "none" } });
      }));

    it("checks the role before the offer", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect(await refusal(ctx, () => create("no-such-offer", w.cashierA))).toMatchObject({ code: "FORBIDDEN" });
      }));

    it("replays a create with the same Idempotency-Key", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const keyed = w.ownerA.with({ idempotencyKey: `pay-${crypto.randomUUID()}` });
        const first = await create(short.id, keyed);
        await advance(60);
        expect(await create(short.id, keyed)).toEqual(first);
        expect((await w.ownerA.client.entities.list("plan-payment")).items).toHaveLength(1);
      }));

    it("refuses to pay when the Paid period ends more than 365 days ahead", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        let endsAt = 0;
        for (let i = 0; i < 400 && endsAt - (await serverNow()).getTime() <= 365 * dayMs; i++) {
          endsAt = at((await pay(long)).paidUntil);
        }
        expect(await refusal(ctx, () => create(short.id))).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "plan", reason: "tooFarAhead", limit: 365 },
        });
        const { paidPeriod } = await businessOf();
        expect(paidPeriod.status).toBe("active");
        expect(at(paidPeriod.endsAt)).toBe(endsAt);
      }));
  });

  describe("settle", () => {
    it("opens the paid plan for exactly the offer days", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const created = await create(short.id);
        const before = (await serverNow()).getTime();
        const paid = await settle(created.id, "succeeded");
        const after = (await serverNow()).getTime();
        expect(paid).toMatchObject({ id: created.id, status: "succeeded", offerId: short.id, days: short.days });
        expect(paid).not.toHaveProperty("confirmationUrl");
        const from = at(paid.paidFrom);
        expect(from).toBeGreaterThanOrEqual(before - 1000);
        expect(from).toBeLessThanOrEqual(after + 1000);
        expect(at(paid.paidUntil) - from).toBe(short.days * dayMs);
        expect(at(paid.settledAt)).toBeGreaterThanOrEqual(before - 1000);
        expect(await get(paid.id)).toEqual(paid);

        const b = await businessOf();
        expect(b.plan.id).toBe("paid");
        expect(b.plan.features).toEqual(expect.arrayContaining(paidFeatures));
        expect(b.plan.quotas).not.toHaveProperty("locations.max");
        expect(b.plan.quotas["partners.max"]).toBe(10);
        expect(b.paidPeriod).toEqual({ status: "active", endsAt: paid.paidUntil });
        expect(b.trial).toEqual({ status: "unavailable" });
        expect(await refusal(ctx, () => w.ownerA.client.commands.startTrial())).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "trial", reason: "paidPlan" },
        });
      }));

    it("ends the Paid period exactly at paidUntil", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const paid = await pay();
        const left = Math.round((at(paid.paidUntil) - (await serverNow()).getTime()) / 1000);
        await later(left - 2);
        expect((await businessOf()).plan.id).toBe("paid");
        await later(2);
        const ended = await businessOf();
        expect(ended.plan).toMatchObject({ id: "free", features: [] });
        expect(ended.plan.quotas).toMatchObject({ "locations.max": 1, "registers.max": 2, "programs.max": 1 });
        expect(ended.paidPeriod).toEqual({ status: "ended", endsAt: paid.paidUntil });
        expect(ended.trial).toEqual({ status: "unavailable" });
      }));

    it("extends the Paid period from its end", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const first = await pay(short);
        const second = await pay(short);
        expect(second.paidFrom).toBe(first.paidUntil);
        expect(at(second.paidUntil) - at(first.paidUntil)).toBe(short.days * dayMs);
        expect((await businessOf()).paidPeriod).toEqual({ status: "active", endsAt: second.paidUntil });
      }));

    it("starts again from now after the Paid period has ended", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const first = await pay(short);
        await later(short.days * day + day);
        const now = (await serverNow()).getTime();
        const second = await pay(short);
        expect(at(second.paidFrom)).toBeGreaterThan(at(first.paidUntil));
        expect(at(second.paidFrom)).toBeGreaterThanOrEqual(now - 1000);
        expect((await businessOf()).paidPeriod).toEqual({ status: "active", endsAt: second.paidUntil });
      }));

    it("changes nothing on canceled", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const created = await create(short.id);
        const canceled = await settle(created.id, "canceled");
        expect(canceled).toMatchObject({ id: created.id, status: "canceled" });
        expect(canceled).not.toHaveProperty("confirmationUrl");
        expect(canceled).not.toHaveProperty("paidFrom");
        expect(canceled).not.toHaveProperty("paidUntil");
        expect(typeof canceled.settledAt).toBe("string");
        expect(await businessOf()).toMatchObject({ plan: { id: "free" }, paidPeriod: { status: "none" }, trial: { status: "available" } });
      }));

    it("never changes a settled Plan payment", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const paid = await pay();
        expect(await settle(paid.id, "canceled")).toEqual(paid);
        expect(await settle(paid.id, "succeeded")).toEqual(paid);
        expect((await businessOf()).paidPeriod).toEqual({ status: "active", endsAt: paid.paidUntil });

        const canceled = await settle((await create(short.id)).id, "canceled");
        expect(await settle(canceled.id, "succeeded")).toEqual(canceled);
        expect((await businessOf()).paidPeriod).toEqual({ status: "active", endsAt: paid.paidUntil });
      }));

    it("answers NOT_FOUND for an unknown Plan payment", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect(await refusal(ctx, () => settle("pay_00000000000000000000000000", "succeeded"))).toMatchObject({ code: "NOT_FOUND" });
      }));

    it("ends a Trial in progress for good", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await w.ownerA.client.commands.startTrial();
        const paid = await pay(short);
        const b = await businessOf();
        expect(b.plan.id).toBe("paid");
        expect(b.trial).toEqual({ status: "unavailable" });
        await later(Math.round((at(paid.paidUntil) - (await serverNow()).getTime()) / 1000) + 1);
        const ended = await businessOf();
        expect(ended.plan.id).toBe("free");
        expect(ended.trial).toEqual({ status: "unavailable" });
      }));

    it("pays per business", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await pay();
        expect((await businessOf(w.ownerB)).paidPeriod).toEqual({ status: "none" });
        expect((await businessOf(w.ownerB)).plan.id).toBe("free");
      }));
  });

  it("filters Plan payments by status", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const paid = await pay();
      const pending = await create(short.id);
      const list = async (status: string) =>
        (await w.ownerA.client.entities.list("plan-payment", { filter: [{ field: "status", op: "eq", value: status }] })).items.map((p) => p.id);
      expect(await list("pending")).toEqual([pending.id]);
      expect(await list("succeeded")).toEqual([paid.id]);
      expect((await w.ownerA.client.entities.list("plan-payment")).items.map((p) => p.id)).toEqual([paid.id, pending.id]);
    }));
});
