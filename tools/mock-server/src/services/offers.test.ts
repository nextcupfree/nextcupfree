// Mock-only timing of Personal offers: what changes between queueing and delivery (docs/protocol.md «Персональные предложения»).
import { describe, expect, it } from "vitest";
import { App } from "../app.ts";
import { loadConfig } from "../platform/config.ts";
import type { CustomerRec } from "../store/store.ts";
import { dispatchDue } from "./broadcasts.ts";
import { customerOffers, moveOffers } from "./offers.ts";
import { createTestBusiness } from "./test-support.ts";

function setup() {
  const app = new App(loadConfig({}));
  const now = app.clock.now();
  const { businessId, programId } = createTestBusiness(app, { plan: { features: ["broadcasts"] } });
  const customers = ["g1", "g2"].map((guestId, i) => {
    app.store.guests.set(guestId, { id: guestId, passkeys: [], createdAt: now });
    app.store.devices.set(`dev-${i}`, { id: `dev-${i}`, token: `dev-${i}`, guestId, push: { endpoint: `https://push.invalid/${i}`, keys: { p256dh: "k", auth: "a" } }, createdAt: now });
    const c: CustomerRec = { id: `cus_${i}`, businessId, guestId, marker: "a", attrs: {}, consent: { textVersion: "1", at: now }, balances: {}, balanceChangedAt: {}, createdAt: now, lastSeenAt: now };
    app.store.customers.set(c.id, c);
    return c;
  });
  const broadcast = (id: string, amount: number) => {
    app.store.broadcasts.set(id, { id, businessId, title: "Скучаем", body: "Загляните", segmentId: "seg_1", offer: { programId, counter: "stamps", amount, validDays: 7 }, status: "queued", attrs: {}, createdAt: now });
    for (const c of customers) app.store.broadcastRecipients.set(`${id}:${c.id}`, { businessId, broadcastId: id, customerId: c.id, queuedAt: now, dueAt: now, state: "pending" });
  };
  const [first, second] = customers as [CustomerRec, CustomerRec];
  return { app, programId, first, second, broadcast };
}

describe("Personal offer dispatch", () => {
  it("creates the offer with the notification", () => {
    const { app, first, broadcast } = setup();
    broadcast("brc_1", 2);
    dispatchDue(app);
    expect(customerOffers(app, first).offers).toMatchObject([{ amount: 2 }]);
    expect(app.store.notifications.find((n) => n.customerId === first.id)?.payload.body).toMatch(/^Загляните\nБонус \+2 к покупке\. Последний день: /);
  });

  it("skips the recipients when the program was turned off after sending", () => {
    const { app, programId, first, broadcast } = setup();
    broadcast("brc_1", 2);
    app.store.programs.get(programId)!.active = false;
    dispatchDue(app);
    expect(app.store.broadcastRecipients.get(`brc_1:${first.id}`)?.state).toBe("skipped");
    expect(app.store.offers.size).toBe(0);
    expect(app.store.notifications).toHaveLength(0);
  });

  it("hides an offer while its program is off", () => {
    const { app, programId, first, broadcast } = setup();
    broadcast("brc_1", 2);
    dispatchDue(app);
    app.store.programs.get(programId)!.active = false;
    expect(customerOffers(app, first)).toEqual({});
    app.store.programs.get(programId)!.active = true;
    expect(customerOffers(app, first).offers).toHaveLength(1);
  });

  it("keeps the survivor's offer of a Broadcast in a merge, even when it is used", () => {
    const { app, first, second, broadcast } = setup();
    broadcast("brc_1", 2);
    dispatchDue(app);
    for (const o of app.store.offers.values()) if (o.customerId === first.id) o.givenAt = app.clock.now();
    moveOffers(app, second.id, first.id);
    expect(app.store.offers.size).toBe(1);
    expect(customerOffers(app, first)).toEqual({});
  });
});
