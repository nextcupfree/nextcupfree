import { beforeEach, describe, expect, it } from "vitest";
import type { CustomerPushReadyEvent } from "@nextcupfree/sdk";
import { Actor, listen, loc, makePushReady, ofType, refusal, scanIn, settle, skipIfNotImplemented, world, type World } from "../support.ts";

describe("push-ready", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  const card = async (businessId: string) => (await w.guest.client.guest.cards()).cards.find((c) => c.business.id === businessId);

  it("needs a Push subscription and the Marketing consent of the business", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      await scanIn(w.b, w.guest);
      const register = listen(w.ownerA, loc(w.a, 0).registerId);
      try {
        await settle();
        const result = await makePushReady(w.guest, w.a.businessId);
        expect(result.cards.find((c) => c.business.id === w.a.businessId)).toMatchObject({ marketingConsent: true, customer: { pushReady: true } });
        expect(await card(w.b.businessId)).toMatchObject({ marketingConsent: false, customer: { pushReady: false } });
        const ev = await register.waitFor(ofType("customer.pushReady"));
        expect((ev.data as CustomerPushReadyEvent).customer).toMatchObject({ id: cid, pushReady: true });
        expect(await w.ownerA.client.entities.get("customer", cid)).toMatchObject({ pushReady: true, marketingConsent: true });
      } finally {
        await register.stop();
      }
    }));

  it("is not push-ready with a subscription alone", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      const result = await w.guest.client.guest.subscribePush({ subscription: { endpoint: "https://push.example/no-consent", keys: { p256dh: "p", auth: "a" } } });
      expect(result.cards[0]).toMatchObject({ marketingConsent: false, customer: { pushReady: false } });
    }));

  it("stops being push-ready when the consent is withdrawn", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const cid = await scanIn(w.a, w.guest);
      await makePushReady(w.guest, w.a.businessId);
      await w.guest.client.guest.withdrawConsent(w.a.businessId);
      expect(await card(w.a.businessId)).toMatchObject({ marketingConsent: false, customer: { pushReady: false } });
      expect(await w.ownerA.client.entities.get("customer", cid)).toMatchObject({ pushReady: false, marketingConsent: false });
      expect(await refusal(ctx, () => w.guest.client.guest.withdrawConsent(w.b.businessId))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("keeps push-ready when the subscription is renewed without a consent", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      await makePushReady(w.guest, w.a.businessId);
      const renewed = await w.guest.client.guest.subscribePush({
        subscription: { endpoint: `https://push.example/${crypto.randomUUID()}`, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } },
      });
      expect(renewed.cards.find((c) => c.business.id === w.a.businessId)).toMatchObject({ marketingConsent: true, customer: { pushReady: true } });
    }));

  it("becomes push-ready again after a new consent", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      await makePushReady(w.guest, w.a.businessId);
      await w.guest.client.guest.withdrawConsent(w.a.businessId);
      await makePushReady(w.guest, w.a.businessId);
      expect(await card(w.a.businessId)).toMatchObject({ marketingConsent: true, customer: { pushReady: true } });
    }));

  it("refuses a consent for a business without a Customer and callers without a device", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      expect(await refusal(ctx, () => makePushReady(w.guest, w.b.businessId))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => makePushReady(new Actor("anonymous"), w.a.businessId))).toMatchObject({ code: "UNAUTHENTICATED" });
    }));
});
