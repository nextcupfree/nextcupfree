import { afterEach, describe, expect, it } from "vitest";
import { type Running, start } from "../server.ts";
import { loadConfig } from "../platform/config.ts";
import { createPlanPayment } from "../services/plan-payments.ts";
import { createStaffSession, createTestBusiness } from "../services/test-support.ts";

describe("/_dev/checkout/{id}", () => {
  let running: Running | undefined;
  afterEach(async () => {
    await running?.close();
    running = undefined;
  });

  /** A pending Plan payment of a fresh business, created as its Owner would. */
  async function pending() {
    running = await start(loadConfig({ PORT: "0" }));
    const app = running.app;
    const { businessId } = createTestBusiness(app, { name: "Кофейня" });
    const { staff } = createStaffSession(app, { businessId, role: "owner" }, false);
    const business = app.store.businesses.get(businessId);
    if (!business) throw new Error("no business");
    const payment = createPlanPayment(app, { business, staff, viewer: "owner" }, { offerId: "month" });
    return { app, businessId, payment };
  }

  it("is the confirmation URL of a new Plan payment and shows the offer with two buttons", async () => {
    const { payment } = await pending();
    expect(payment.confirmationUrl).toBe(`${running?.url}/_dev/checkout/${payment.id}`);
    const res = await fetch(payment.confirmationUrl ?? "");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("form-action 'self' http://localhost:5174");
    const html = await res.text();
    expect(html).toContain("990");
    expect(html).toContain(`action="/_dev/checkout/${payment.id}/succeeded"`);
    expect(html).toContain(`action="/_dev/checkout/${payment.id}/canceled"`);
  });

  it("settles on a button and sends the Owner back to the plan page of the admin app", async () => {
    const { app, businessId, payment } = await pending();
    const res = await fetch(`${running?.url}/_dev/checkout/${payment.id}/succeeded`, { method: "POST", redirect: "manual" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`http://localhost:5174/plan?payment=${payment.id}`);
    expect(app.store.planPayments.get(payment.id)?.status).toBe("succeeded");
    expect(app.store.businesses.get(businessId)?.paidUntil).toBeGreaterThan(app.clock.now());
  });

  it("cancels on the other button", async () => {
    const { app, payment } = await pending();
    const res = await fetch(`${running?.url}/_dev/checkout/${payment.id}/canceled`, { method: "POST", redirect: "manual" });
    expect(res.status).toBe(303);
    expect(app.store.planPayments.get(payment.id)?.status).toBe("canceled");
  });

  it("answers 404 for an unknown payment and without test support", async () => {
    running = await start(loadConfig({ PORT: "0" }));
    expect((await fetch(`${running.url}/_dev/checkout/pay_missing`)).status).toBe(404);
    await running.close();
    running = await start(loadConfig({ PORT: "0", MOCK_TEST_SUPPORT: "0" }));
    expect((await fetch(`${running.url}/_dev/checkout/pay_missing`)).status).not.toBe(200);
  });
});
