// Broadcasts: recipients, plan features, quotas, quiet hours, schedule and cancel (docs/protocol.md, «Рассылки»).
import { beforeEach, describe, expect, it } from "vitest";
import type { Broadcast, Segment } from "@nextcupfree/sdk";
import {
  Actor,
  advance,
  advanceToLocal,
  exampleProgram,
  loc,
  makePushReady,
  notificationsAfterDispatch,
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
const recent = [{ field: "lastSeenAt", op: "gte" as const, value: "-30d" }];

async function segment(owner: Actor, filters: Array<{ field: string; op: "gte"; value: string }> = []): Promise<Segment> {
  return (await owner.client.entities.create("segment", { name: filters.length ? "Были за 30 дней" : "Все клиенты", query: { dataset: "customers", filters } })) as Segment;
}

async function draft(owner: Actor, segmentId: string, extra: { scheduledAt?: string; title?: string } = {}): Promise<Broadcast> {
  return (await owner.client.entities.create("broadcast", {
    title: extra.title ?? "Новое меню",
    body: "Попробуйте тыквенный латте",
    url: "https://example.com/menu",
    segmentId,
    ...(extra.scheduledAt ? { scheduledAt: extra.scheduledAt } : {}),
  })) as Broadcast;
}

/** A guest that scanned business A at a location and is Push-ready there. */
async function readyGuest(w: World, name: string, location = 0): Promise<{ guest: Actor; customerId: string }> {
  const guest = new Actor(name);
  const customerId = await scanIn(w.a, guest, location);
  await makePushReady(guest, w.a.businessId);
  return { guest, customerId };
}

describe("broadcasts", () => {
  let w: World;
  // Broadcasts need the plan feature `broadcasts`; tests add other features and quotas on top.
  const setup = async (opts: WorldOptions = {}) => {
    w = await world(exampleProgram(), {
      planA: { ...opts.planA, features: ["broadcasts", ...(opts.planA?.features ?? [])] },
      // Business B may send too, so a foreign broadcast is NOT_FOUND rather than a missing feature.
      planB: { features: ["broadcasts"] },
    });
    await advanceToLocal(12, 0);
  };
  beforeEach(async () => {
    await setup();
  });

  it("is sent by the Owner of the business only", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await readyGuest(w, "g1");
      const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
      expect(await refusal(ctx, () => w.cashierA.client.commands.broadcastSend({ broadcastId: b.id }))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => w.ownerB.client.commands.broadcastSend({ broadcastId: b.id }))).toMatchObject({ code: "NOT_FOUND" });
      expect(await w.ownerA.client.entities.get("broadcast", b.id)).toMatchObject({ status: "draft" });
    }));

  it("sends to Push-ready Customers of the segment only", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const ready = await readyGuest(w, "ready");
      const withdrawn = await readyGuest(w, "withdrawn");
      await withdrawn.guest.client.guest.withdrawConsent(w.a.businessId);
      const noConsent = new Actor("no-consent");
      const noConsentId = await scanIn(w.a, noConsent);
      await noConsent.client.guest.subscribePush({ subscription: { endpoint: "https://push.example/no-consent", keys: { p256dh: "p", auth: "a" } } });
      const scannedOnly = await scanIn(w.a, new Actor("scanned-only"));

      const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
      const { broadcast } = await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id });
      expect(broadcast).toMatchObject({ id: b.id, status: "queued", recipients: 1 });

      const [n] = await waitForNotifications(ready.customerId);
      expect(n?.payload).toMatchObject({ kind: "broadcast", title: "Новое меню", body: "Попробуйте тыквенный латте", url: "https://example.com/menu", businessId: w.a.businessId });
      expect(await waitForBroadcast(w.ownerA, b.id, "sent")).toMatchObject({ recipients: 1, delivered: 1 });
      for (const cid of [withdrawn.customerId, noConsentId, scannedOnly]) expect(await notificationsAfterDispatch(cid)).toEqual([]);
    }));

  it("refuses a segment without Push-ready Customers", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
      expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: b.id }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "segmentId" },
      });
      expect(await w.ownerA.client.entities.get("broadcast", b.id)).toMatchObject({ status: "draft" });
    }));

  it("sends a draft only once", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await readyGuest(w, "g1");
      const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
      await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id });
      expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: b.id }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "status" },
      });
    }));

  it("replays a send with the same Idempotency-Key", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const { customerId } = await readyGuest(w, "g1");
      const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
      const fixed = w.ownerA.with({ idempotencyKey: "broadcast-send-replay-0001" });
      const first = await fixed.client.commands.broadcastSend({ broadcastId: b.id });
      const second = await fixed.client.commands.broadcastSend({ broadcastId: b.id });
      expect(second.broadcast).toMatchObject({ id: b.id, recipients: 1 });
      expect(second.broadcast.recipients).toBe(first.broadcast.recipients);
      await waitForNotifications(customerId);
      expect(await notificationsAfterDispatch(customerId)).toHaveLength(1);
    }));

  describe("plan features", () => {
    it("needs broadcasts.segments for a segment with filters", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await readyGuest(w, "g1");
        const b = await draft(w.ownerA, (await segment(w.ownerA, recent)).id);
        expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: b.id }))).toMatchObject({
          code: "FEATURE_NOT_IN_PLAN",
          status: 403,
          details: { feature: "broadcasts.segments" },
        });
        expect(await w.ownerA.client.entities.get("broadcast", b.id)).toMatchObject({ status: "draft" });
      }));

    it("needs broadcasts.scheduled for scheduledAt", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await readyGuest(w, "g1");
        const at = new Date((await serverNow()).getTime() + 2 * 3600 * 1000).toISOString();
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id, { scheduledAt: at });
        expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: b.id }))).toMatchObject({
          code: "FEATURE_NOT_IN_PLAN",
          details: { feature: "broadcasts.scheduled" },
        });
      }));

    it("sends a scheduled broadcast to a filtered segment at scheduledAt", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup({ planA: { features: ["broadcasts.segments", "broadcasts.scheduled"] } });
        const { customerId } = await readyGuest(w, "g1");
        const at = new Date((await serverNow()).getTime() + 2 * 3600 * 1000).toISOString();
        const b = await draft(w.ownerA, (await segment(w.ownerA, recent)).id, { scheduledAt: at });
        expect((await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id })).broadcast).toMatchObject({ status: "queued", recipients: 1 });
        expect(await notificationsAfterDispatch(customerId)).toEqual([]);
        await advance(2 * 3600 + 60);
        await waitForNotifications(customerId);
        expect(await waitForBroadcast(w.ownerA, b.id, "sent")).toMatchObject({ delivered: 1 });
      }));

    it("refuses scheduledAt in the past", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup({ planA: { features: ["broadcasts.scheduled"] } });
        await readyGuest(w, "g1");
        const at = new Date((await serverNow()).getTime() - 3600 * 1000).toISOString();
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id, { scheduledAt: at });
        expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: b.id }))).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "scheduledAt" },
        });
      }));
  });

  describe("quotas", () => {
    it("allows one broadcast per Customer per year with the free quotas", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await readyGuest(w, "g1");
        const all = await segment(w.ownerA);
        await w.ownerA.client.commands.broadcastSend({ broadcastId: (await draft(w.ownerA, all.id)).id });
        const second = await draft(w.ownerA, all.id, { title: "Ещё" });
        expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: second.id }))).toMatchObject({
          code: "QUOTA_EXCEEDED",
          status: 422,
          details: { quota: "broadcasts.perCustomerPerYear", limit: 1 },
        });
        await advance(366 * day);
        // A staff session does not outlive a year: sign the Owner in again.
        const owner = await staff("ownerA-next-year", w.a.businessId, "owner");
        expect((await owner.client.commands.broadcastSend({ broadcastId: second.id })).broadcast).toMatchObject({ recipients: 1 });
      }));

    it("never sends more than two broadcasts per Customer per week", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup({ planA: { quotas: { "broadcasts.perCustomerPerYear": 10 } } });
        await readyGuest(w, "g1");
        const all = await segment(w.ownerA);
        for (const title of ["Один", "Два"]) await w.ownerA.client.commands.broadcastSend({ broadcastId: (await draft(w.ownerA, all.id, { title })).id });
        const third = await draft(w.ownerA, all.id, { title: "Три" });
        expect(await refusal(ctx, () => w.ownerA.client.commands.broadcastSend({ broadcastId: third.id }))).toMatchObject({
          code: "QUOTA_EXCEEDED",
          details: { quota: "broadcasts.perCustomerPerWeek", limit: 2 },
        });
        await advance(8 * day);
        expect((await w.ownerA.client.commands.broadcastSend({ broadcastId: third.id })).broadcast).toMatchObject({ recipients: 1 });
      }));

    it("skips Customers over the quota and sends to the rest", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const first = await readyGuest(w, "g1");
        const all = await segment(w.ownerA);
        await w.ownerA.client.commands.broadcastSend({ broadcastId: (await draft(w.ownerA, all.id)).id });
        const second = await readyGuest(w, "g2");
        const b = await draft(w.ownerA, all.id, { title: "Второй" });
        expect((await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id })).broadcast).toMatchObject({ recipients: 1 });
        expect((await waitForNotifications(second.customerId))[0]?.payload).toMatchObject({ title: "Второй" });
        await waitForNotifications(first.customerId);
        expect((await notificationsAfterDispatch(first.customerId)).map((n) => n.payload.title)).toEqual(["Новое меню"]);
      }));
  });

  describe("quiet hours", () => {
    it("delivers at 09:00 local time", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { customerId } = await readyGuest(w, "g1");
        await advanceToLocal(23, 0);
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
        expect((await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id })).broadcast).toMatchObject({ status: "queued", recipients: 1 });
        expect(await notificationsAfterDispatch(customerId)).toEqual([]);
        expect(await w.ownerA.client.entities.get("broadcast", b.id)).toMatchObject({ status: "queued", delivered: 0 });
        await advanceToLocal(9, 1);
        await waitForNotifications(customerId);
        expect(await waitForBroadcast(w.ownerA, b.id, "sent")).toMatchObject({ delivered: 1 });
      }));

    it("uses the time zone of the Location of the latest Scan", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await w.ownerA.client.entities.update("location", loc(w.a, 0).locationId, { timezone: "Asia/Vladivostok" });
        const east = await readyGuest(w, "east", 0);
        const west = await readyGuest(w, "west", 1); // Location without a time zone → Europe/Moscow
        await advanceToLocal(15, 0); // 22:00 in Vladivostok
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
        expect((await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id })).broadcast).toMatchObject({ recipients: 2 });
        await waitForNotifications(west.customerId);
        expect(await notificationsAfterDispatch(east.customerId)).toEqual([]);
        expect(await waitForBroadcast(w.ownerA, b.id, "sending")).toMatchObject({ delivered: 1 });
        await advanceToLocal(9, 1, "Asia/Vladivostok");
        await waitForNotifications(east.customerId);
        expect(await waitForBroadcast(w.ownerA, b.id, "sent")).toMatchObject({ delivered: 2 });
      }));
  });

  describe("draft changes", () => {
    const image = "https://example.com/menu.png";

    it("keeps the link and the image when a patch does not name them", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
        await w.ownerA.client.entities.update("broadcast", b.id, { imageUrl: image });
        expect(await w.ownerA.client.entities.update("broadcast", b.id, { title: "Осеннее меню" })).toMatchObject({
          title: "Осеннее меню",
          url: "https://example.com/menu",
          imageUrl: image,
        });
      }));

    it("removes the link with url: null and keeps the image", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
        await w.ownerA.client.entities.update("broadcast", b.id, { imageUrl: image });
        await w.ownerA.client.entities.update("broadcast", b.id, { url: null });
        const read = (await w.ownerA.client.entities.get("broadcast", b.id)) as Broadcast;
        expect(read).not.toHaveProperty("url");
        expect(read.imageUrl).toBe(image);
      }));

    it("removes the image with imageUrl: null and sets it again with a string", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
        await w.ownerA.client.entities.update("broadcast", b.id, { imageUrl: image });
        await w.ownerA.client.entities.update("broadcast", b.id, { imageUrl: null });
        const cleared = (await w.ownerA.client.entities.get("broadcast", b.id)) as Broadcast;
        expect(cleared).not.toHaveProperty("imageUrl");
        expect(cleared.url).toBe("https://example.com/menu");
        await w.ownerA.client.entities.update("broadcast", b.id, { imageUrl: "https://example.com/new.png" });
        expect(await w.ownerA.client.entities.get("broadcast", b.id)).toMatchObject({ imageUrl: "https://example.com/new.png" });
      }));

    it("refuses to remove the link of a queued broadcast", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await readyGuest(w, "g1");
        await advanceToLocal(23, 0);
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
        await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id });
        expect(await refusal(ctx, () => w.ownerA.client.entities.update("broadcast", b.id, { url: null }))).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "status" },
        });
        expect(await w.ownerA.client.entities.get("broadcast", b.id)).toMatchObject({ url: "https://example.com/menu" });
      }));

    it("refuses to cancel and remove the link in one patch", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
        expect(await refusal(ctx, () => w.ownerA.client.entities.update("broadcast", b.id, { status: "cancelled", url: null }))).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "status" },
        });
        expect(await w.ownerA.client.entities.get("broadcast", b.id)).toMatchObject({ status: "draft", url: "https://example.com/menu" });
      }));
  });

  describe("cancel and consent", () => {
    it("cancels a queued broadcast and frees the quota", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { customerId } = await readyGuest(w, "g1");
        await advanceToLocal(23, 0);
        const all = await segment(w.ownerA);
        const b = await draft(w.ownerA, all.id);
        await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id });
        expect(await refusal(ctx, () => w.ownerA.client.entities.update("broadcast", b.id, { title: "Поздно" }))).toMatchObject({
          code: "VALIDATION_FAILED",
          details: { field: "status" },
        });
        expect(await w.ownerA.client.entities.update("broadcast", b.id, { status: "cancelled" })).toMatchObject({ status: "cancelled" });
        await advanceToLocal(9, 1);
        expect(await notificationsAfterDispatch(customerId)).toEqual([]);
        const next = await draft(w.ownerA, all.id, { title: "Снова" });
        expect((await w.ownerA.client.commands.broadcastSend({ broadcastId: next.id })).broadcast).toMatchObject({ recipients: 1 });
        expect((await waitForNotifications(customerId))[0]?.payload).toMatchObject({ title: "Снова" });
      }));

    it("skips a recipient who withdrew the consent before delivery", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { guest, customerId } = await readyGuest(w, "g1");
        await advanceToLocal(23, 0);
        const b = await draft(w.ownerA, (await segment(w.ownerA)).id);
        await w.ownerA.client.commands.broadcastSend({ broadcastId: b.id });
        await guest.client.guest.withdrawConsent(w.a.businessId);
        await advanceToLocal(9, 1);
        expect(await waitForBroadcast(w.ownerA, b.id, "sent")).toMatchObject({ recipients: 1, delivered: 0 });
        expect(await notificationsAfterDispatch(customerId)).toEqual([]);
      }));
  });
});
