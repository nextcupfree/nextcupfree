// Mock-only timing of Survey invitations: the dispatch re-check between queueing and delivery (docs/protocol.md «Рассылки»).
import { describe, expect, it } from "vitest";
import { App } from "../app.ts";
import { loadConfig } from "../platform/config.ts";
import type { CustomerRec } from "../store/store.ts";
import { dispatchDue } from "./broadcasts.ts";
import { createTestBusiness } from "./test-support.ts";

function setup() {
  const app = new App(loadConfig({}));
  const now = app.clock.now();
  const { businessId } = createTestBusiness(app, { plan: { features: ["broadcasts", "surveys"] } });
  const customers: CustomerRec[] = ["g1", "g2"].map((guestId, i) => {
    app.store.guests.set(guestId, { id: guestId, passkeys: [], createdAt: now });
    app.store.devices.set(`dev-${i}`, { id: `dev-${i}`, token: `dev-${i}`, guestId, push: { endpoint: `https://push.invalid/${i}`, keys: { p256dh: "k", auth: "a" } }, createdAt: now });
    const c: CustomerRec = { id: `cus_${i}`, businessId, guestId, marker: "a", attrs: {}, consent: { textVersion: "1", at: now }, balances: {}, balanceChangedAt: {}, createdAt: now, lastSeenAt: now };
    app.store.customers.set(c.id, c);
    return c;
  });
  app.store.surveys.set("srv_1", { id: "srv_1", businessId, title: "Опрос", questions: [{ id: "taste", kind: "rating", text: "Вкус", required: true }], status: "active", showAfterAccrual: true, createdAt: now });
  app.store.broadcasts.set("brc_1", { id: "brc_1", businessId, title: "Опрос", body: "Ответьте", segmentId: "seg_1", surveyId: "srv_1", status: "queued", attrs: {}, createdAt: now });
  for (const c of customers) {
    app.store.broadcastRecipients.set(`brc_1:${c.id}`, { businessId, broadcastId: "brc_1", customerId: c.id, queuedAt: now, dueAt: now, state: "pending" });
  }
  const stateOf = (customerId: string) => app.store.broadcastRecipients.get(`brc_1:${customerId}`)?.state;
  return { app, businessId, customers, stateOf, now };
}

describe("Survey invitation dispatch", () => {
  it("skips a Customer who answered after queueing and delivers the others with surveyId", () => {
    const { app, businessId, customers, stateOf, now } = setup();
    const [answered, fresh] = customers as [CustomerRec, CustomerRec];
    app.store.surveyResponses.set("srs_1", { id: "srs_1", businessId, surveyId: "srv_1", customerId: answered.id, answers: [{ questionId: "taste", rating: 5 }], createdAt: now });
    dispatchDue(app);
    expect(stateOf(answered.id)).toBe("skipped");
    expect(stateOf(fresh.id)).toBe("dispatched");
    expect(app.store.notifications.map((n) => [n.customerId, n.payload.surveyId])).toEqual([[fresh.id, "srv_1"]]);
  });

  it("skips every recipient once the survey is closed", () => {
    const { app, customers, stateOf } = setup();
    app.store.surveys.get("srv_1")!.status = "closed";
    dispatchDue(app);
    expect(customers.map((c) => stateOf(c.id))).toEqual(["skipped", "skipped"]);
    expect(app.store.notifications).toEqual([]);
  });
});
