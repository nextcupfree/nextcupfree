// Reminders: program rules, occasions, once per occasion, frequency, quiet hours (docs/protocol.md, «Напоминания»).
import { beforeEach, describe, expect, it } from "vitest";
import type { Broadcast, ProgramConfig, Reminders, Segment } from "@nextcupfree/sdk";
import {
  Actor,
  admin,
  advance,
  advanceToLocal,
  freshEmail,
  lastEmail,
  type NotificationKind,
  makePushReady,
  query,
  refusal,
  scanIn,
  skipIfNotImplemented,
  world,
  type World,
  type WorldOptions,
} from "../support.ts";

const day = 86400;
const hour = 3600;
const reminderKinds = ["reminder.almostThere", "reminder.rewardWaiting", "reminder.winBack", "reminder.expiring"] as const satisfies readonly NotificationKind[];

/** Stamps program without accrual limits in the way: rewards cost 6 (and 10 when asked). */
function program(rewards: number[] = [6], expireAfterDays?: number): ProgramConfig {
  return {
    mechanic: "stamps",
    assetPack: "coffee-classic",
    counters: { stamps: { maxPerOperation: 10, cooldownMinutes: 0, ...(expireAfterDays ? { expireAfterDays } : {}) } },
    rewards: rewards.map((cost) => ({ id: `reward-${cost}`, counter: "stamps", cost, attrs: { public: { title: `Награда ${cost}` } } })),
  };
}

/** Reminder notifications of a Customer, newest first. */
async function remindersOf(customerId: string) {
  const { items } = await admin.client.testSupport.notifications({ customerId });
  return items.filter((n) => (reminderKinds as readonly string[]).includes(n.payload.kind));
}

/** Waits until a Customer has `count` Reminders (they are found and delivered in the background). */
async function waitForReminders(customerId: string, count = 1, timeoutMs = 6000) {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const items = await remindersOf(customerId);
    if (items.length >= count) return items;
    if (performance.now() > deadline) throw new Error(`${customerId}: ${items.length} reminder(s) after ${timeoutMs} ms, expected ${count}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** Gives the background scan and dispatch time to run, then returns the Reminders of a Customer. */
async function remindersAfterDispatch(customerId: string) {
  await new Promise((r) => setTimeout(r, 2500));
  return remindersOf(customerId);
}

describe("reminders", () => {
  let w: World;
  // Reminders need the plan feature `reminders` (and `broadcasts` for the shared weekly limit).
  const setup = async (rewards: number[] = [6], opts: WorldOptions & { expireAfterDays?: number; plain?: boolean } = {}) => {
    const features = opts.plain ? [] : ["reminders", "broadcasts", ...(opts.planA?.features ?? [])];
    w = await world(program(rewards, opts.expireAfterDays), { planA: { ...opts.planA, features } });
    await advanceToLocal(12, 0);
  };
  beforeEach(async () => {
    await setup();
  });

  const setReminders = (reminders: Reminders) => w.ownerA.client.entities.update("program", w.a.programId, { reminders });
  const adjust = (customerId: string, amount: number) =>
    w.ownerA.client.commands.operationAdjust({ customerId, programId: w.a.programId, counter: "stamps", amount, reason: "conformance" });

  /** A guest that scanned business A and is Push-ready there, with `stamps` on the card. */
  async function readyGuest(name: string, stamps = 0): Promise<{ guest: Actor; customerId: string }> {
    const guest = new Actor(name);
    const customerId = await scanIn(w.a, guest);
    await makePushReady(guest, w.a.businessId);
    if (stamps > 0) await adjust(customerId, stamps);
    return { guest, customerId };
  }

  describe("program rules", () => {
    it("are off by default and saved by the Owner", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const before = (await w.ownerA.client.entities.get("program", w.a.programId)) as ProgramConfig;
        expect(before.reminders ?? {}).toEqual({});
        await setReminders({ almostThere: { afterDays: 7 }, winBack: { afterDays: 30 } });
        expect(await w.ownerA.client.entities.get("program", w.a.programId)).toMatchObject({
          reminders: { almostThere: { afterDays: 7 }, winBack: { afterDays: 30 } },
        });
        await setReminders({ rewardWaiting: { afterDays: 3 } });
        const replaced = (await w.ownerA.client.entities.get("program", w.a.programId)) as ProgramConfig;
        expect(replaced.reminders).toEqual({ rewardWaiting: { afterDays: 3 } });
        await setReminders({});
        const cleared = (await w.ownerA.client.entities.get("program", w.a.programId)) as ProgramConfig;
        expect(cleared.reminders ?? {}).toEqual({});
      }));

    it.for([
      { reminders: { almostThere: { afterDays: 0 } }, field: "reminders.almostThere.afterDays" },
      { reminders: { almostThere: { afterDays: 91 } }, field: "reminders.almostThere.afterDays" },
      { reminders: { rewardWaiting: { afterDays: 0 } }, field: "reminders.rewardWaiting.afterDays" },
      { reminders: { rewardWaiting: { afterDays: 91 } }, field: "reminders.rewardWaiting.afterDays" },
      { reminders: { winBack: { afterDays: 6 } }, field: "reminders.winBack.afterDays" },
      { reminders: { winBack: { afterDays: 366 } }, field: "reminders.winBack.afterDays" },
      { reminders: { birthday: { afterDays: 1 } }, field: "reminders.birthday" },
    ])("refuses $field = $reminders", async ({ reminders, field }, ctx) => {
      const err = await refusal(ctx, () => w.ownerA.client.entities.update("program", w.a.programId, { reminders: reminders as Reminders }));
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field } });
    });

    it("are changed by the Owner only and not shown to guests", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect(await refusal(ctx, () => w.cashierA.client.entities.update("program", w.a.programId, { reminders: { winBack: { afterDays: 30 } } }))).toMatchObject({
          code: "FORBIDDEN",
        });
        await setReminders({ winBack: { afterDays: 30 } });
        const scan = await w.guest.client.guest.scan({ registerCode: w.a.locations[0]?.registerCode ?? "" });
        for (const p of scan.programs) expect(p).not.toHaveProperty("reminders");
      }));
  });

  describe("occasions", () => {
    it("sends almostThere once when one Stamp is left for afterDays", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setReminders({ almostThere: { afterDays: 7 } });
        const { customerId } = await readyGuest("g1", 5);
        await advance(7 * day - hour);
        expect(await remindersAfterDispatch(customerId)).toEqual([]);
        await advance(hour);
        const [n] = await waitForReminders(customerId);
        expect(n?.payload).toMatchObject({ kind: "reminder.almostThere", businessId: w.a.businessId });
        expect(n?.payload.title).toBeTruthy();
        expect(n?.payload.body).toBeTruthy();
        expect(n?.payload).not.toHaveProperty("confirmToken");
        await advance(day);
        expect(await remindersAfterDispatch(customerId)).toHaveLength(1);

        const { objects } = await query(w.ownerA, {
          dataset: "notifications",
          measures: ["count"],
          filters: [{ field: "kind", op: "in", value: [...reminderKinds] }],
        });
        expect(objects).toEqual([{ count: 1 }]);
      }));

    it("sends nothing while the rule is off or the Customer is not Push-ready", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const off = await readyGuest("off", 5);
        await advance(8 * day);
        expect(await remindersAfterDispatch(off.customerId)).toEqual([]);

        await setReminders({ almostThere: { afterDays: 1 } });
        const withdrawn = await readyGuest("withdrawn", 5);
        await withdrawn.guest.client.guest.withdrawConsent(w.a.businessId);
        const noPush = new Actor("no-push");
        const noPushId = await scanIn(w.a, noPush);
        await adjust(noPushId, 5);
        await advance(2 * day);
        await waitForReminders(off.customerId);
        expect(await remindersAfterDispatch(withdrawn.customerId)).toEqual([]);
        expect(await remindersOf(noPushId)).toEqual([]);
      }));

    it("starts a new occasion when the balance changes", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setReminders({ almostThere: { afterDays: 7 } });
        const { customerId } = await readyGuest("g1", 4);
        await advance(5 * day);
        await adjust(customerId, 1);
        await advance(3 * day);
        expect(await remindersAfterDispatch(customerId)).toEqual([]);
        await advance(4 * day);
        expect((await waitForReminders(customerId))[0]?.payload).toMatchObject({ kind: "reminder.almostThere" });
      }));

    it("sends rewardWaiting, not almostThere, when the balance covers a reward", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup([6, 10]);
        await setReminders({ almostThere: { afterDays: 3 }, rewardWaiting: { afterDays: 3 } });
        const { customerId } = await readyGuest("g1", 9);
        await advance(3 * day);
        await waitForReminders(customerId);
        expect((await remindersAfterDispatch(customerId)).map((n) => n.payload.kind)).toEqual(["reminder.rewardWaiting"]);
      }));

    it("sends winBack after afterDays without a Scan, again after the next Scan", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setReminders({ winBack: { afterDays: 30 } });
        const { guest, customerId } = await readyGuest("g1");
        await advance(29 * day);
        expect(await remindersAfterDispatch(customerId)).toEqual([]);
        await advance(day);
        expect((await waitForReminders(customerId))[0]?.payload).toMatchObject({ kind: "reminder.winBack", businessId: w.a.businessId });
        await scanIn(w.a, guest);
        await advance(30 * day);
        expect((await waitForReminders(customerId, 2)).map((n) => n.payload.kind)).toEqual(["reminder.winBack", "reminder.winBack"]);
      }));

    it("ignores occasions older than afterDays + 30 days", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        // Staff sessions do not outlive the jump: the rule is set first, and the scanner
        // only sees the clock before and after it.
        await setReminders({ almostThere: { afterDays: 7 } });
        const { customerId } = await readyGuest("g1", 5);
        await advance(38 * day);
        expect(await remindersAfterDispatch(customerId)).toEqual([]);
      }));

    it("starts a balance occasion again when guests merge", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setReminders({ almostThere: { afterDays: 7 } });
        const email = freshEmail("guest");
        const { guest } = await readyGuest("g1", 3);
        await guest.client.guest.recovery.requestEmail({ email });
        await guest.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });
        await advance(5 * day);
        const phone = (await readyGuest("phone", 2)).guest;
        await advance(3 * day);
        await phone.client.guest.recovery.requestEmail({ email });
        const merged = await phone.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });
        const kept = merged.cards[0]?.customer.id ?? "";
        // 5 stamps since the merge (day 8): not due on day 12, due on day 15.
        await advance(4 * day);
        expect(await remindersAfterDispatch(kept)).toEqual([]);
        await advance(3 * day);
        expect((await waitForReminders(kept))[0]?.payload).toMatchObject({ kind: "reminder.almostThere" });
      }));

    it("sends nothing to a deleted guest", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setReminders({ almostThere: { afterDays: 1 } });
        const { guest, customerId } = await readyGuest("g1", 5);
        await guest.client.guest.deleteData();
        await advance(2 * day);
        expect(await remindersAfterDispatch(customerId)).toEqual([]);
      }));
  });

  describe("expiring", () => {
    it.for([
      { name: "without an expiring counter", expireAfterDays: undefined, reminders: { expiring: { beforeDays: 3 } }, field: "reminders.expiring" },
      { name: "beforeDays not below expireAfterDays", expireAfterDays: 7, reminders: { expiring: { beforeDays: 7 } }, field: "reminders.expiring.beforeDays" },
      { name: "beforeDays 0", expireAfterDays: 30, reminders: { expiring: { beforeDays: 0 } }, field: "reminders.expiring.beforeDays" },
      { name: "beforeDays 31", expireAfterDays: 60, reminders: { expiring: { beforeDays: 31 } }, field: "reminders.expiring.beforeDays" },
    ])("refuses $name", async ({ expireAfterDays, reminders, field }, ctx) => {
      await setup([6], expireAfterDays ? { expireAfterDays } : {});
      const err = await refusal(ctx, () => setReminders(reminders as Reminders));
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field } });
    });

    it("sends expiring once, beforeDays before the balance expires", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup([6], { expireAfterDays: 30 });
        await setReminders({ expiring: { beforeDays: 3 } });
        const { customerId } = await readyGuest("g1", 2);
        await advance(27 * day - hour);
        expect(await remindersAfterDispatch(customerId)).toEqual([]);
        await advance(hour);
        const [n] = await waitForReminders(customerId);
        expect(n?.payload).toMatchObject({ kind: "reminder.expiring", businessId: w.a.businessId });
        expect(n?.payload.body).toContain("2");
        await advance(day);
        expect(await remindersAfterDispatch(customerId)).toHaveLength(1);
      }));

    it("starts a new occasion when the balance changes", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup([6], { expireAfterDays: 30 });
        await setReminders({ expiring: { beforeDays: 3 } });
        const { customerId } = await readyGuest("g1", 2);
        await advance(20 * day);
        await adjust(customerId, 1);
        await advance(7 * day);
        expect(await remindersAfterDispatch(customerId)).toEqual([]);
        await advance(20 * day);
        expect((await waitForReminders(customerId))[0]?.payload).toMatchObject({ kind: "reminder.expiring" });
      }));

    it("sends nothing without the plan feature or after the balance expired", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup([6], { expireAfterDays: 30, plain: true });
        await setReminders({ expiring: { beforeDays: 3 } });
        const free = await readyGuest("free", 2);
        await advance(28 * day);
        expect(await remindersAfterDispatch(free.customerId)).toEqual([]);

        await setup([6], { expireAfterDays: 30 });
        await setReminders({ expiring: { beforeDays: 3 } });
        const late = await readyGuest("late", 2);
        // The whole window passes in one jump: the occasion is stale at expiry.
        await advance(31 * day);
        expect(await remindersAfterDispatch(late.customerId)).toEqual([]);
      }));
  });

  describe("delivery", () => {
    it("delivers at 09:00 local time", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setReminders({ almostThere: { afterDays: 7 } });
        await advanceToLocal(23, 0);
        const { customerId } = await readyGuest("g1", 5);
        await advance(7 * day);
        expect(await remindersAfterDispatch(customerId)).toEqual([]);
        await advanceToLocal(9, 1);
        expect((await waitForReminders(customerId))[0]?.payload).toMatchObject({ kind: "reminder.almostThere" });
      }));

    it("leaves 24 hours between two Reminders of a business", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setReminders({ almostThere: { afterDays: 7 }, winBack: { afterDays: 7 } });
        const { customerId } = await readyGuest("g1", 5);
        await advance(7 * day);
        await waitForReminders(customerId);
        expect(await remindersAfterDispatch(customerId)).toHaveLength(1);
        await advance(day);
        const both = await waitForReminders(customerId, 2);
        expect(both.map((n) => n.payload.kind).sort()).toEqual(["reminder.almostThere", "reminder.winBack"]);
      }));

    describe("weekly limit shared with Broadcasts", () => {
      const yearly = { planA: { quotas: { "broadcasts.perCustomerPerYear": 10 } } };

      async function broadcast(title: string) {
        const all = (await w.ownerA.client.entities.create("segment", { name: "Все клиенты", query: { dataset: "customers", filters: [] } })) as Segment;
        const b = (await w.ownerA.client.entities.create("broadcast", { title, body: "Текст", segmentId: all.id })) as Broadcast;
        return () => w.ownerA.client.commands.broadcastSend({ broadcastId: b.id });
      }

      it("holds a Reminder while two Broadcasts were queued in 7 days", (ctx) =>
        skipIfNotImplemented(ctx, async () => {
          await setup([6], yearly);
          await setReminders({ almostThere: { afterDays: 7 } });
          const { customerId } = await readyGuest("g1", 5);
          await advance(6 * day);
          for (const title of ["Один", "Два"]) await (await broadcast(title))();
          await advance(day);
          expect(await remindersAfterDispatch(customerId)).toEqual([]);
          await advance(7 * day);
          expect((await waitForReminders(customerId))[0]?.payload).toMatchObject({ kind: "reminder.almostThere" });
        }));

      it("counts a Reminder toward perCustomerPerWeek of a Broadcast", (ctx) =>
        skipIfNotImplemented(ctx, async () => {
          await setup([6], yearly);
          await setReminders({ almostThere: { afterDays: 7 } });
          const { customerId } = await readyGuest("g1", 5);
          await advance(7 * day);
          await waitForReminders(customerId);
          expect((await (await broadcast("Один"))()).broadcast).toMatchObject({ recipients: 1 });
          expect(await refusal(ctx, await broadcast("Два"))).toMatchObject({
            code: "QUOTA_EXCEEDED",
            details: { quota: "broadcasts.perCustomerPerWeek", limit: 2 },
          });
        }));
    });
  });
});
