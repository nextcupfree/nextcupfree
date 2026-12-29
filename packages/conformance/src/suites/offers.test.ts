// Personal offers: a bonus with a deadline that comes with a Broadcast or a winBack Reminder (docs/protocol.md «Персональные предложения»).
import { beforeEach, describe, expect, it } from "vitest";
import type { Broadcast, BroadcastOffer, ProgramConfig, RegisterEvent, Segment } from "@nextcupfree/sdk";
import {
  Actor,
  advance,
  advanceToLocal,
  listen,
  loc,
  makePushReady,
  notificationsAfterDispatch,
  operationsOf,
  refusal,
  scanIn,
  serverNow,
  settle,
  skipIfNotImplemented,
  waitForNotifications,
  world,
  type World,
} from "../support.ts";

const day = 86400;

/** Stamps program without accrual limits in the way; the reward costs 6. */
function program(counter: ProgramConfig["counters"][string] = {}): ProgramConfig {
  return {
    mechanic: "stamps",
    assetPack: "coffee-classic",
    counters: { stamps: { maxPerOperation: 10, cooldownMinutes: 0, ...counter } },
    rewards: [{ id: "coffee", counter: "stamps", cost: 6, attrs: { public: { title: "Кофе" } } }],
  };
}

/** The end of the Moscow day `days` after `at` (Moscow is UTC+3 all year). */
function moscowDeadline(at: Date, days: number): string {
  const local = new Date(at.getTime() + 3 * 3600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days + 1) - 3 * 3600_000).toISOString();
}

describe("personal offers", () => {
  let w: World;
  const setup = async (config: ProgramConfig = program()) => {
    const features = ["broadcasts", "reminders"];
    w = await world(config, { planA: { features, quotas: { "broadcasts.perCustomerPerWeek": 100, "broadcasts.perCustomerPerYear": 100 } }, planB: { features } });
    await advanceToLocal(12, 0);
  };
  beforeEach(async () => {
    await setup();
  });

  const terms = (over: Partial<BroadcastOffer> = {}): BroadcastOffer => ({ programId: w.a.programId, counter: "stamps", amount: 1, validDays: 7, ...over });
  async function segmentId(owner: Actor = w.ownerA): Promise<string> {
    return ((await owner.client.entities.create("segment", { name: "Все", query: { dataset: "customers" } })) as Segment).id;
  }
  async function draft(offer: BroadcastOffer | undefined, owner: Actor = w.ownerA): Promise<Broadcast> {
    const input = { title: "Скучаем", body: "Загляните к нам", segmentId: await segmentId(owner), ...(offer ? { offer } : {}) };
    return (await owner.client.entities.create("broadcast", input)) as Broadcast;
  }
  const send = (b: Broadcast) => w.ownerA.client.commands.broadcastSend({ broadcastId: b.id });
  async function readyGuest(name: string): Promise<{ guest: Actor; customerId: string }> {
    const guest = new Actor(name);
    const customerId = await scanIn(w.a, guest);
    await makePushReady(guest, w.a.businessId);
    return { guest, customerId };
  }
  const cardOffers = async (guest: Actor) => (await guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId)?.customer.offers ?? [];
  const accrue = (customerId: string, amount = 1) =>
    w.cashierA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "stamps", amount, registerId: loc(w.a, 0).registerId });
  const offerBonuses = (r: Awaited<ReturnType<typeof accrue>>) => (r.bonuses ?? []).filter((o) => o.kind === "offer");
  const stored = async (id: string) => (await w.ownerA.client.entities.get("broadcast", id)) as Broadcast;

  describe("settings", () => {
    it("are saved with a Broadcast, changed and removed with null", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const b = await draft(terms());
        expect(b.offer).toEqual(terms());
        await w.ownerA.client.entities.update("broadcast", b.id, { title: "Другой заголовок" });
        expect((await stored(b.id)).offer).toEqual(terms());
        await w.ownerA.client.entities.update("broadcast", b.id, { offer: terms({ amount: 2, validDays: 1 }) });
        expect((await stored(b.id)).offer).toEqual(terms({ amount: 2, validDays: 1 }));
        await w.ownerA.client.entities.update("broadcast", b.id, { offer: null });
        expect((await stored(b.id)).offer ?? undefined).toBeUndefined();
      }));

    it.for([
      { over: { counter: "coins" }, field: "offer.counter" },
      { over: { amount: 0 }, field: "offer.amount" },
      { over: { amount: 6 }, field: "offer.amount" }, // a whole reward
      { over: { validDays: 0 }, field: "offer.validDays" },
      { over: { validDays: 31 }, field: "offer.validDays" },
    ])("refuse $over of a Broadcast", async ({ over, field }, ctx) => {
      expect(await refusal(ctx, () => draft(terms(over)))).toMatchObject({ code: "VALIDATION_FAILED", details: { field } });
    });

    it("refuse a program of another business", async (ctx) => {
      expect(await refusal(ctx, () => draft(terms({ programId: w.b.programId })))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "offer.programId" },
      });
    });

    it("refuse a winBack offer of a whole reward", async (ctx) => {
      const reminders = { winBack: { afterDays: 30, offer: { counter: "stamps", amount: 6, validDays: 7 } } };
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("program", w.a.programId, { reminders }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "reminders.winBack.offer.amount" },
      });
    });

    it("are checked again by broadcast.send", async (ctx) => {
      await readyGuest("g1");
      const b = await skipIfNotImplemented(ctx, () => draft(terms({ amount: 3 })));
      const rewards = program().rewards.map((r) => ({ ...r, cost: 3 }));
      await w.ownerA.client.entities.update("program", w.a.programId, { rewards });
      expect(await refusal(ctx, () => send(b))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "offer.amount" } });
      await w.ownerA.client.entities.update("program", w.a.programId, { rewards: program().rewards, active: false });
      expect(await refusal(ctx, () => send(b))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "offer.programId" } });
      expect(await stored(b.id)).toMatchObject({ status: "draft" });
    });
  });

  describe("with a Broadcast", () => {
    it("reaches the guest and staff and gives one bonus", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { guest, customerId } = await readyGuest("g1");
        const sentAt = await serverNow();
        await send(await draft(terms({ amount: 2 })));
        const [n] = await waitForNotifications(customerId);
        // The server adds a line of its own after the Owner's text.
        expect(n?.payload.body).toMatch(/^Загляните к нам\s.*\+2/s);
        const [offer, ...rest] = await cardOffers(guest);
        expect(rest).toEqual([]);
        expect(offer).toMatchObject({ programId: w.a.programId, counter: "stamps", amount: 2 });
        expect(new Date(offer?.expiresAt ?? 0).toISOString()).toBe(moscowDeadline(sentAt, 7));
        expect((await w.ownerA.client.entities.get("customer", customerId)) as object).toMatchObject({ offers: [{ id: offer?.id }] });

        const register = listen(w.cashierA, loc(w.a, 0).registerId);
        await settle();
        const result = await accrue(customerId);
        expect(offerBonuses(result)).toMatchObject([
          { amount: 2, counter: "stamps", customerId, staffId: result.operation.staffId, registerId: loc(w.a, 0).registerId },
        ]);
        expect(result.balance).toBe(3);
        const event = await register.waitFor((e: RegisterEvent): e is Extract<RegisterEvent, { type: "accrual.created" }> =>
          e.type === "accrual.created" && e.data.operation.kind === "offer");
        await register.stop();
        expect(event.data.customer.offers ?? []).toEqual([]);
        expect(await cardOffers(guest)).toEqual([]);
        expect(offerBonuses(await accrue(customerId))).toEqual([]);
        expect((await operationsOf(w.ownerA, customerId)).filter((o) => o.kind === "offer")).toHaveLength(1);
      }));

    it("is not created for a guest who withdrew consent before the delivery", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { guest, customerId } = await readyGuest("g1");
        await advanceToLocal(23, 0);
        await send(await draft(terms()));
        await guest.client.guest.withdrawConsent(w.a.businessId);
        await advanceToLocal(9, 5);
        expect(await notificationsAfterDispatch(customerId)).toEqual([]);
        expect(await cardOffers(guest)).toEqual([]);
      }));

    it("counts the days from the delivery after quiet hours", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { guest, customerId } = await readyGuest("g1");
        await advanceToLocal(23, 0);
        await send(await draft(terms({ validDays: 1 })));
        expect(await notificationsAfterDispatch(customerId)).toEqual([]);
        expect(await cardOffers(guest)).toEqual([]);
        const morning = await advanceToLocal(9, 5);
        await waitForNotifications(customerId);
        const [offer] = await cardOffers(guest);
        expect(new Date(offer?.expiresAt ?? 0).toISOString()).toBe(moscowDeadline(morning, 1));
      }));

    it("ends at the deadline", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { guest, customerId } = await readyGuest("g1");
        await send(await draft(terms({ validDays: 1 })));
        await waitForNotifications(customerId);
        await advance(day); // the last day, noon
        expect(await cardOffers(guest)).toHaveLength(1);
        await advance(day / 2 + 60); // a minute past midnight
        expect(await cardOffers(guest)).toEqual([]);
        expect(offerBonuses(await accrue(customerId))).toEqual([]);
      }));

    it("gives two offers one per accrual, the earliest deadline first", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { guest, customerId } = await readyGuest("g1");
        await send(await draft(terms({ amount: 1, validDays: 9 })));
        await waitForNotifications(customerId, 1);
        await send(await draft(terms({ amount: 2, validDays: 3 })));
        await waitForNotifications(customerId, 2);
        expect((await cardOffers(guest)).map((o) => o.amount)).toEqual([2, 1]);
        expect(offerBonuses(await accrue(customerId))).toMatchObject([{ amount: 2 }]);
        expect(offerBonuses(await accrue(customerId))).toMatchObject([{ amount: 1 }]);
      }));

    it("waits while the card has no room and is cut to the room left", async (ctx) => {
      await setup(program({ carryOver: false }));
      await skipIfNotImplemented(ctx, async () => {
        const { guest, customerId } = await readyGuest("g1");
        await send(await draft(terms({ amount: 3 })));
        await waitForNotifications(customerId);
        expect(offerBonuses(await accrue(customerId, 6))).toEqual([]);
        expect(await cardOffers(guest)).toHaveLength(1);
        await w.ownerA.client.commands.operationAdjust({ customerId, programId: w.a.programId, counter: "stamps", amount: -6, reason: "conformance" });
        const cut = await accrue(customerId, 4);
        expect(offerBonuses(cut)).toMatchObject([{ amount: 2 }]);
        expect(cut.balance).toBe(6);
        expect(await cardOffers(guest)).toEqual([]);
      });
    });

    it("is given once for a repeated and for concurrent accruals", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { customerId } = await readyGuest("g1");
        await send(await draft(terms()));
        await waitForNotifications(customerId);
        const fixed = w.cashierA.with({ idempotencyKey: "offer-accrual-replay-0001" });
        const input = { customerId, programId: w.a.programId, counter: "stamps", amount: 1 };
        await Promise.all([fixed.client.commands.accrualCreate(input), accrue(customerId), accrue(customerId)]);
        await fixed.client.commands.accrualCreate(input);
        expect((await operationsOf(w.ownerA, customerId)).filter((o) => o.kind === "offer")).toHaveLength(1);
      }));

    it("keeps the terms it was sent with", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { guest, customerId } = await readyGuest("g1");
        await send(await draft(terms({ amount: 4 })));
        await waitForNotifications(customerId);
        // The offer would not fit the program any more.
        await w.ownerA.client.entities.update("program", w.a.programId, { rewards: [{ id: "tea", counter: "stamps", cost: 3 }] });
        expect(await cardOffers(guest)).toMatchObject([{ amount: 4 }]);
      }));

    it("works after the plan that sent it has ended", async (ctx) => {
      w = await world(program());
      await advanceToLocal(12, 0);
      await skipIfNotImplemented(ctx, async () => {
        await w.ownerA.client.commands.startTrial();
        const { guest, customerId } = await readyGuest("g1");
        await send(await draft(terms({ validDays: 30 })));
        await waitForNotifications(customerId);
        await advance(15 * day);
        expect(((await w.ownerA.client.entities.get("business", w.a.businessId)) as { plan: { features: string[] } }).plan.features).toEqual([]);
        expect(await cardOffers(guest)).toHaveLength(1);
        expect(offerBonuses(await accrue(customerId))).toMatchObject([{ amount: 1 }]);
      });
    });

    it("does not show or work in another business", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { guest, customerId } = await readyGuest("g1");
        const inB = await scanIn(w.b, guest);
        await send(await draft(terms()));
        await waitForNotifications(customerId);
        const cards = (await guest.client.guest.cards()).cards;
        expect(cards.find((c) => c.business.id === w.b.businessId)?.customer.offers ?? []).toEqual([]);
        const result = await w.ownerB.client.commands.accrualCreate({ customerId: inB, programId: w.b.programId, counter: "stamps", amount: 1 });
        expect(result.bonuses ?? []).toEqual([]);
      }));
  });

  describe("with a winBack Reminder", () => {
    const winBack = (offer?: { counter: string; amount: number; validDays: number }) => ({ winBack: { afterDays: 7, ...(offer ? { offer } : {}) } });

    it("comes with the Reminder and gives the bonus", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await w.ownerA.client.entities.update("program", w.a.programId, { reminders: winBack({ counter: "stamps", amount: 2, validDays: 5 }) });
        const { guest, customerId } = await readyGuest("g1");
        await advance(7 * day + 60);
        const [n] = await waitForNotifications(customerId, 1, "reminder.winBack");
        expect(n?.payload.body).toMatch(/\+2/);
        expect(await cardOffers(guest)).toMatchObject([{ amount: 2, counter: "stamps", programId: w.a.programId }]);
        expect(offerBonuses(await accrue(customerId))).toMatchObject([{ amount: 2 }]);
      }));

    it("creates nothing without an offer in the rule", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await w.ownerA.client.entities.update("program", w.a.programId, { reminders: winBack() });
        const { guest, customerId } = await readyGuest("g1");
        await advance(7 * day + 60);
        await waitForNotifications(customerId, 1, "reminder.winBack");
        expect(await cardOffers(guest)).toEqual([]);
      }));
  });

  it("moves with the card on recovery, one per Broadcast", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const kept = await readyGuest("kept");
      const phone = await readyGuest("phone");
      await send(await draft(terms({ amount: 2 })));
      await waitForNotifications(kept.customerId);
      await waitForNotifications(phone.customerId);
      const [own] = await cardOffers(kept.guest);
      const link = await kept.guest.client.guest.createInstallLink();
      await phone.guest.client.guest.claimInstall({ token: link.manifestUrl.split("/").pop() ?? "" });
      expect((await cardOffers(phone.guest)).map((o) => o.id)).toEqual([own?.id]);
    }));
});
