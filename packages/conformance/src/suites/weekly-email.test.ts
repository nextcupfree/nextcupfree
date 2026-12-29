// The Weekly email to the Owner (docs/protocol.md «Письмо недели»).
import type { Broadcast, Segment } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor, advance, advanceToLocal, advanceToMonday, apiUrl, loc, localWeekday, makePushReady, pointsProgram, refusal, scanIn, serverNow, skipIfNotImplemented, staff,
  staffWithEmail, waitForNotifications, waitForWeeklyEmail, weeklyEmails, world, type World,
} from "../support.ts";

const day = 86_400;

describe("weekly email", () => {
  let w: World;
  beforeEach(async () => {
    w = await world(pointsProgram(), { planA: { features: ["broadcasts"] } });
    // Tuesday at noon: a test may scan now and still be in the same week an hour later.
    await advanceToMonday(12);
    await advance(day);
    w.ownerA = await staff("ownerA", w.a.businessId, "owner");
    w.ownerB = await staff("ownerB", w.b.businessId, "owner");
  });

  const background = () => new Promise((r) => setTimeout(r, 2500));
  const setting = (actor: Actor, id: string, body: Record<string, unknown>) => actor.client.entities.update("staff", id, body as never);
  /** The date of the Monday `weeks` before the server's current week. */
  const mondayBefore = async (weeks: number) => {
    const now = await serverNow();
    const monday = new Date(now.getTime() - (localWeekday(now) - 1 + weeks * 7) * day * 1000);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(monday);
  };

  it("counts the last week and goes once, on Monday from 9:00", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const anna = await staffWithEmail(w.ownerA, "anna", "owner");
      const cashier = await staffWithEmail(w.ownerA, "kassa", "cashier");
      const other = await staffWithEmail(w.ownerB, "boris", "owner");
      await scanIn(w.a, w.guest);
      await scanIn(w.a, new Actor("second"), 1);
      await scanIn(w.b, w.guest);
      await advanceToMonday(8, 55);
      await background();
      expect(await weeklyEmails(anna.email)).toEqual([]);
      await advanceToLocal(9, 1);
      const first = await waitForWeeklyEmail(anna.email);
      expect(first.token).toBeTruthy();
      expect(first.weekly).toMatchObject({ weekStart: await mondayBefore(1), visits: 2, newCustomers: 2, rewards: 0 });
      expect(first.weekly).not.toHaveProperty("cameBack");
      expect(first.weekly).not.toHaveProperty("advice");
      expect((await waitForWeeklyEmail(other.email)).weekly).toMatchObject({ visits: 1, newCustomers: 1 });
      expect(await weeklyEmails(cashier.email)).toEqual([]);

      // The next week: one visit of a known guest, compared with the week before.
      await advance(day);
      await scanIn(w.a, w.guest);
      await background();
      expect(await weeklyEmails(anna.email)).toHaveLength(1);
      await advanceToMonday(10);
      const second = await waitForWeeklyEmail(anna.email, 2);
      expect(second.weekly).toMatchObject({ weekStart: await mondayBefore(1), visits: 1, previousVisits: 2, newCustomers: 0 });
      expect(second.token).toBe(first.token);
      // Nobody came to B: no email, not even an empty one.
      await background();
      expect(await weeklyEmails(other.email)).toHaveLength(1);
    }));

  it("is skipped when the server missed its 48 hours", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const anna = await staffWithEmail(w.ownerA, "anna", "owner");
      await scanIn(w.a, w.guest);
      // From Tuesday to Wednesday of the next week, over the whole sending time.
      await advance(8 * day);
      await background();
      expect(await weeklyEmails(anna.email)).toEqual([]);
    }));

  it("counts the guests who came back after a message and their receipts", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const customerId = await scanIn(w.a, w.guest);
      await makePushReady(w.guest, w.a.businessId);
      // Away for more than 14 days.
      await advance(15 * day);
      w.ownerA = await staff("ownerA-later", w.a.businessId, "owner");
      const anna = await staffWithEmail(w.ownerA, "anna", "owner");
      const { client } = w.ownerA;
      const segment = (await client.entities.create("segment", { name: "Все клиенты", query: { dataset: "customers", filters: [] } })) as Segment;
      const broadcast = (await client.entities.create("broadcast", { title: "Новое меню", body: "Попробуйте тыквенный латте", segmentId: segment.id })) as Broadcast;
      await client.commands.broadcastSend({ broadcastId: broadcast.id });
      await waitForNotifications(customerId);
      await advance(3600);
      await scanIn(w.a, w.guest);
      await client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "points", receiptAmount: 45_000, registerId: loc(w.a, 0).registerId });
      await scanIn(w.a, new Actor("passer-by"));
      await advanceToMonday(10);
      const { weekly } = await waitForWeeklyEmail(anna.email);
      expect(weekly).toMatchObject({ visits: 2, previousVisits: 0, newCustomers: 1, cameBack: 1, receipts: 45_000 });
      expect(weekly).not.toHaveProperty("rewards");
    }));

  it("is turned off by the token without a session, once and for good", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const anna = await staffWithEmail(w.ownerA, "anna", "owner");
      const ben = await staffWithEmail(w.ownerA, "ben", "owner");
      await scanIn(w.a, w.guest);
      await advanceToMonday(10);
      const token = (await waitForWeeklyEmail(anna.email)).token ?? "";
      expect((await waitForWeeklyEmail(ben.email)).token).not.toBe(token);
      const nobody = new Actor("nobody");
      expect(await refusal(ctx, () => nobody.client.auth.unsubscribeWeeklyEmail({ token: `${token}x` }))).toMatchObject({ code: "NOT_FOUND" });
      const url = `${apiUrl}/weekly-email/unsubscribe?token=${encodeURIComponent(token)}`;
      // Opening the address changes nothing: mail services follow links on their own.
      expect((await fetch(url)).ok).toBe(false);
      const own = async () => (await anna.actor.client.auth.session()).staff.weeklyEmails;
      expect(await own()).toBe(true);
      // What a mail service sends: a form, no Origin, no Idempotency-Key.
      const oneClick = () => fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
      expect((await oneClick()).status).toBe(204);
      expect((await oneClick()).status).toBe(204);
      await nobody.client.auth.unsubscribeWeeklyEmail({ token });
      expect(await own()).toBe(false);

      await advance(day);
      await scanIn(w.a, w.guest);
      await advanceToMonday(10);
      await waitForWeeklyEmail(ben.email, 2);
      expect(await weeklyEmails(anna.email)).toHaveLength(1);
      // Turned on again, the next week comes with the same token.
      await setting(anna.actor, anna.staffId, { weeklyEmails: true });
      await advance(day);
      await scanIn(w.a, w.guest);
      await advanceToMonday(10);
      expect((await waitForWeeklyEmail(anna.email, 2)).token).toBe(token);
    }));

  it("is an Owner's own setting, on by default", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const ownerId = (await w.ownerA.client.auth.session()).staff.id;
      const second = await staffWithEmail(w.ownerA, "second", "owner");
      const cashier = await staffWithEmail(w.ownerA, "kassa", "cashier");
      const own = async () => (await w.ownerA.client.auth.session()).staff.weeklyEmails;
      expect(await own()).toBe(true);
      for (const id of [second.staffId, cashier.staffId]) expect(await w.ownerA.client.entities.get("staff", id)).not.toHaveProperty("weeklyEmails");
      expect((await cashier.actor.client.auth.session()).staff).not.toHaveProperty("weeklyEmails");
      await setting(w.ownerA, ownerId, { weeklyEmails: false });
      expect(await own()).toBe(false);
      expect(await refusal(ctx, () => setting(w.ownerA, ownerId, { weeklyEmails: null }))).toMatchObject({ code: "VALIDATION_FAILED" });
      for (const id of [second.staffId, cashier.staffId]) expect(await refusal(ctx, () => setting(w.ownerA, id, { weeklyEmails: false }))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => setting(cashier.actor, cashier.staffId, { weeklyEmails: false }))).toMatchObject({ code: "FORBIDDEN" });
    }));
});
