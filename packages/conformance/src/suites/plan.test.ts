// Plan, Trial and the effective plan; paid Broadcasts and Reminders (docs/protocol.md, «Тариф и пробный период»).
import { beforeEach, describe, expect, it } from "vitest";
import type { Broadcast, Schemas, Segment } from "@nextcupfree/sdk";

type Business = Schemas["Business"];
import {
  Actor,
  advance,
  advanceToLocal,
  exampleProgram,
  makePushReady,
  notificationsAfterDispatch,
  notificationsOf,
  refusal,
  scanIn,
  serverNow,
  skipIfNotImplemented,
  staff,
  waitForBroadcast,
  waitForNotifications,
  world,
  type World,
  type WorldOptions,
} from "../support.ts";

const day = 86400;
const trialSeconds = 14 * day;
const paidFeatures = ["birthday", "branding", "broadcasts", "broadcasts.scheduled", "broadcasts.segments", "export", "happyHours", "referrals", "reminders", "reports.builder", "surveys", "tiers"];

describe("plan and trial", () => {
  let w: World;
  const setup = async (opts: WorldOptions = {}) => {
    w = await world(exampleProgram(), opts);
    await advanceToLocal(12, 0);
  };
  beforeEach(async () => {
    await setup();
  });

  const businessOf = async (actor: Actor): Promise<Business> => (await actor.client.auth.session()).business;
  const start = (actor: Actor = w.ownerA) => actor.client.commands.startTrial();

  /** A guest of business A, Push-ready there, with `stamps` on the card. */
  async function readyGuest(name: string, stamps = 0): Promise<{ guest: Actor; customerId: string }> {
    const guest = new Actor(name);
    const customerId = await scanIn(w.a, guest);
    await makePushReady(guest, w.a.businessId);
    if (stamps > 0) {
      await w.ownerA.client.commands.operationAdjust({ customerId, programId: w.a.programId, counter: "stamps", amount: stamps, reason: "conformance" });
    }
    return { guest, customerId };
  }

  async function draft(scheduledAt?: string): Promise<Broadcast> {
    const all = (await w.ownerA.client.entities.create("segment", { name: "Все клиенты", query: { dataset: "customers", filters: [] } })) as Segment;
    return (await w.ownerA.client.entities.create("broadcast", {
      title: "Новое меню",
      body: "Попробуйте тыквенный латте",
      segmentId: all.id,
      ...(scheduledAt ? { scheduledAt } : {}),
    })) as Broadcast;
  }

  describe("trial", () => {
    it("is available on a new free business, for the Owner and the Cashier to see", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const owner = await businessOf(w.ownerA);
        expect(owner.plan.id).toBe("free");
        expect(owner.trial).toEqual({ status: "available" });
        expect((await businessOf(w.cashierA)).trial).toEqual({ status: "available" });
      }));

    it("starts for 14 days with every paid feature and no Location, Register or Program quota", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const before = (await serverNow()).getTime();
        const b = await start();
        const after = (await serverNow()).getTime();
        expect(b.plan.id).toBe("trial");
        expect([...b.plan.features].sort()).toEqual(expect.arrayContaining(paidFeatures));
        expect(b.plan.quotas).not.toHaveProperty("locations.max");
        expect(b.plan.quotas).not.toHaveProperty("registers.max");
        expect(b.plan.quotas).not.toHaveProperty("programs.max");
        expect(b.plan.quotas["broadcasts.perCustomerPerWeek"]).toBe(2);
        expect(b.plan.quotas["partners.max"]).toBe(10);
        expect(b.trial.status).toBe("active");
        const endsAt = Date.parse(b.trial.endsAt ?? "");
        expect(endsAt).toBeGreaterThanOrEqual(before + trialSeconds * 1000 - 1000);
        expect(endsAt).toBeLessThanOrEqual(after + trialSeconds * 1000 + 1000);
        expect(await businessOf(w.ownerA)).toMatchObject({ plan: { id: "trial" }, trial: { status: "active", endsAt: b.trial.endsAt } });
      }));

    it("is started by the Owner only", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect(await refusal(ctx, () => start(w.cashierA))).toMatchObject({ code: "FORBIDDEN", status: 403 });
        expect((await businessOf(w.ownerA)).trial).toEqual({ status: "available" });
      }));

    it("replays a start with the same Idempotency-Key and refuses a second start", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const keyed = w.ownerA.with({ idempotencyKey: `trial-${crypto.randomUUID()}` });
        const first = await start(keyed);
        await advance(60);
        expect(await start(keyed)).toEqual(first);
        expect(await refusal(ctx, () => start())).toMatchObject({
          code: "VALIDATION_FAILED",
          status: 400,
          details: { field: "trial", reason: "used" },
        });
      }));

    it("ends exactly at endsAt and cannot be started again", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const b = await start();
        await advance(trialSeconds - 1);
        expect((await businessOf(w.ownerA)).plan.id).toBe("trial");
        await advance(1);
        const ended = await businessOf(w.ownerA);
        expect(ended.plan).toMatchObject({ id: "free", features: [] });
        expect(ended.plan.quotas).toMatchObject({ "locations.max": 1, "registers.max": 2, "programs.max": 1, "partners.max": 2 });
        expect(ended.trial).toEqual({ status: "ended", endsAt: b.trial.endsAt });
        expect(await refusal(ctx, () => start())).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "trial", reason: "used" } });
      }));

    it("is unavailable on a paid plan, which stays in force", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup({ planA: { id: "paid", features: ["broadcasts"] } });
        const b = await businessOf(w.ownerA);
        expect(b.plan).toMatchObject({ id: "paid", features: ["broadcasts"] });
        expect(b.trial).toEqual({ status: "unavailable" });
        expect(await refusal(ctx, () => start())).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "trial", reason: "paidPlan" } });
      }));
  });

  describe("broadcasts", () => {
    it("needs the plan feature broadcasts, checked first", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await readyGuest("g1");
        const b = await draft();
        expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: b.id }))).toMatchObject({
          code: "FEATURE_NOT_IN_PLAN",
          status: 403,
          details: { feature: "broadcasts" },
        });
        expect(await w.ownerA.client.entities.get("broadcast", b.id)).toMatchObject({ status: "draft" });
        expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: "brd_00000000000000000000000000" }))).toMatchObject({
          code: "FEATURE_NOT_IN_PLAN",
          details: { feature: "broadcasts" },
        });
      }));

    it("are sent during the Trial", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { customerId } = await readyGuest("g1");
        await start();
        const b = await draft();
        expect((await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id })).broadcast).toMatchObject({ recipients: 1 });
        await waitForNotifications(customerId);
      }));

    it("skips recipients of a broadcast queued in the Trial and due after it", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { customerId } = await readyGuest("g1");
        const trial = await start();
        const due = new Date(Date.parse(trial.trial.endsAt ?? "") + 3600 * 1000).toISOString();
        const b = await draft(due);
        expect((await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id })).broadcast).toMatchObject({ recipients: 1 });
        await advance(trialSeconds + 2 * 3600);
        expect(await notificationsAfterDispatch(customerId)).toEqual([]);
        await waitForBroadcast(w.ownerA, b.id, "sent");
      }));
  });

  describe("reminders", () => {
    const almostThere = { almostThere: { afterDays: 7 } };
    const setReminders = () => w.ownerA.client.entities.update("program", w.a.programId, { reminders: almostThere });

    it("are saved on the free plan but never sent", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setReminders();
        expect(await w.ownerA.client.entities.get("program", w.a.programId)).toMatchObject({ reminders: almostThere });
        const { customerId } = await readyGuest("g1", 5);
        await advance(7 * day);
        expect(await notificationsAfterDispatch(customerId, "reminder.almostThere")).toEqual([]);
      }));

    it("are sent during the Trial", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await start();
        await setReminders();
        const { customerId } = await readyGuest("g1", 5);
        await advance(7 * day);
        await waitForNotifications(customerId, 1, "reminder.almostThere", 6000);
      }));

    it("stop when the Trial has ended", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await start();
        await setReminders();
        const { customerId } = await readyGuest("g1", 5);
        await advance(trialSeconds + day);
        expect(await notificationsAfterDispatch(customerId, "reminder.almostThere")).toEqual([]);
        expect(await notificationsOf(customerId, "reminder.almostThere")).toEqual([]);
      }));
  });

  describe("downgrade", () => {
    it("shows the branding to guests only while the Trial lasts", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const guest = new Actor("g1");
        const scan = () => guest.client.guest.scan({ registerCode: w.a.locations[0]?.registerCode ?? "" });
        expect((await scan()).business.branding).toBe(false);
        await start();
        expect((await scan()).business.branding).toBe(true);
        await advance(trialSeconds);
        expect((await scan()).business.branding).toBe(false);
      }));

    it("keeps Locations created in the Trial and refuses new ones after it", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const owner = await staff("ownerB", w.b.businessId, "owner");
        const create = (name: string) => owner.client.entities.create("location", { name });
        expect(await refusal(ctx, () => create("Вторая"))).toMatchObject({ code: "QUOTA_EXCEEDED", details: { quota: "locations.max", limit: 1 } });
        await start(owner);
        await create("Вторая");
        await create("Третья");
        await advance(trialSeconds);
        expect(await refusal(ctx, () => create("Четвёртая"))).toMatchObject({ code: "QUOTA_EXCEEDED", details: { quota: "locations.max", limit: 1 } });
        expect((await owner.client.entities.list("location")).items).toHaveLength(3);
      }));
  });

  it("starts the Trial per business", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await start();
      expect((await businessOf(w.ownerB)).trial).toEqual({ status: "available" });
    }));
});
