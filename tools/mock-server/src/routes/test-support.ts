import { type Handlers, noContent, ok } from "../platform/http.ts";
import type { S } from "../store/store.ts";
import { dispatchDue } from "../services/broadcasts.ts";
import { dispatchLowRatings } from "../services/feedback.ts";
import { dispatchWeeklyEmails } from "../services/weekly-email.ts";
import { runReminders } from "../services/reminders.ts";
import { planPaymentView, settlePlanPayment } from "../services/plan-payments.ts";
import { authorize } from "../services/social.ts";
import { createStaffSession, createTestBusiness } from "../services/test-support.ts";
import { walletUpdates } from "../services/wallet.ts";

const iso = (ms: number) => new Date(ms).toISOString();

export const testSupportHandlers: Handlers = {
  testReset: ({ app }) => {
    app.reset();
    return noContent();
  },
  testCreateBusiness: ({ app, body }) => ok(createTestBusiness(app, body as S["TestBusinessInput"])),
  testCreateStaffSession: ({ app, body, secure }) => {
    const { staff, cookie } = createStaffSession(app, body as S["TestStaffSessionInput"], secure);
    return { status: 200, body: { staffId: staff.id }, cookies: [cookie] };
  },
  testSetClock: ({ app, body }) => {
    app.clock.setOffset((body as S["TestClockInput"]).offsetSeconds);
    return ok({ now: app.clock.iso(), offsetSeconds: app.clock.offsetSeconds });
  },
  testSettlePlanPayment: ({ app, params, body }) =>
    ok(planPaymentView(app, settlePlanPayment(app, params["id"] ?? "", (body as S["TestPlanPaymentSettleInput"]).result))),
  testSocialAuthorize: ({ app, body }) => ok({ params: authorize(app, body as S["TestSocialAuthorizeInput"]).params }),
  testListNotifications: ({ app, query }) => {
    // Broadcasts and Reminders due after a clock move appear without waiting for the timer.
    dispatchDue(app);
    runReminders(app);
    const customerId = query["customerId"] as string | undefined;
    const items = app.store.notifications
      .filter((n) => customerId === undefined || n.customerId === customerId)
      .map((n) => ({ id: n.id, ...(n.customerId ? { customerId: n.customerId } : {}), payload: n.payload, sentAt: iso(n.sentAt) }));
    return ok({ items });
  },
  testListWalletUpdates: ({ app, query }) => ok(walletUpdates(app, query["customerId"] as string | undefined)),
  testListEmails: ({ app, query }) => {
    dispatchLowRatings(app);
    dispatchWeeklyEmails(app);
    const to = (query["to"] as string | undefined)?.toLowerCase();
    const items = app.store.emails.filter((e) => to === undefined || e.to === to).map((e) => ({ to: e.to, kind: e.kind, ...(e.token !== undefined ? { token: e.token } : {}), ...(e.weekly ? { weekly: structuredClone(e.weekly) } : {}), sentAt: iso(e.sentAt) }));
    return ok({ items });
  },
};
