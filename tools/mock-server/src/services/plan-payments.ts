// Plan payments (docs/protocol.md, «Оплата тарифа»): the Owner prepays a Paid period; the
// simulated provider of the mock settles it (`/_dev/checkout/{id}`, `/_test/plan-payments/{id}/settle`).
import type { App } from "../app.ts";
import { extendPaidPeriod, paidPlan, prepayHorizonDays, tooFarAhead } from "../models/plan.ts";
import { Failure, notFound } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { PlanPaymentRec, S } from "../store/store.ts";
import type { StaffCaller } from "./access.ts";
import { planPayment as view } from "./views.ts";

const log = logger("plan-payments");

export type SettleResult = S["TestPlanPaymentSettleInput"]["result"];

export function planPaymentsOf(app: App, businessId: string): PlanPaymentRec[] {
  return [...app.store.planPayments.values()].filter((p) => p.businessId === businessId);
}

/** Where the provider sends the Owner back: `<admin app>/plan?payment=<id>` (docs/protocol.md, «Ссылки на админку»). */
export function returnUrl(app: App, id: string): string {
  return `${app.config.adminAppUrl}/plan?payment=${encodeURIComponent(id)}`;
}

/** The payment page of the simulated provider. */
export function checkoutUrl(app: App, id: string): string {
  return `${app.baseUrl}/_dev/checkout/${encodeURIComponent(id)}`;
}

const refused = (field: string, reason: string, extra: Record<string, unknown> = {}) =>
  new Failure("VALIDATION_FAILED", `the Plan payment is refused: ${reason}`, { field, reason, ...extra });

/** `planPayment.create`: role (by the route), offer, operator plan, prepay horizon; then a `pending` payment. */
export function createPlanPayment(app: App, caller: StaffCaller, input: S["PlanPaymentInput"]): S["PlanPayment"] {
  const b = caller.business;
  const now = app.clock.now();
  const offer = app.config.planOffers.find((o) => o.id === input.offerId);
  if (!offer) {
    log.debug("payment refused", { businessId: b.id, reason: "unknown", offerId: input.offerId });
    throw refused("offerId", "unknown");
  }
  if (b.plan.id !== "free") {
    log.debug("payment refused", { businessId: b.id, reason: "operatorPlan", planId: b.plan.id });
    throw refused("plan", "operatorPlan");
  }
  if (tooFarAhead(b, now)) {
    log.debug("payment refused", { businessId: b.id, reason: "tooFarAhead", paidUntil: b.paidUntil });
    throw refused("plan", "tooFarAhead", { limit: prepayHorizonDays });
  }
  const rec: PlanPaymentRec = {
    id: newId("pay"),
    businessId: b.id,
    offerId: offer.id,
    days: offer.days,
    price: { ...offer.price },
    status: "pending",
    staffId: caller.staff.id,
    createdAt: now,
  };
  app.store.planPayments.set(rec.id, rec);
  log.debug("payment created", { businessId: b.id, paymentId: rec.id, offerId: offer.id, days: offer.days });
  return view(rec, checkoutUrl(app, rec.id));
}

/**
 * The provider outcome of a Plan payment. Only a `pending` one changes; `succeeded` extends the
 * Paid period with a fresh copy of the paid template and ends a Trial that still lasts.
 */
export function settlePlanPayment(app: App, id: string, result: SettleResult): PlanPaymentRec {
  const rec = app.store.planPayments.get(id);
  if (!rec) throw notFound("plan payment");
  if (rec.status !== "pending") {
    log.debug("settle ignored", { paymentId: id, status: rec.status, result });
    return rec;
  }
  const now = app.clock.now();
  rec.status = result;
  rec.settledAt = now;
  if (result === "succeeded") {
    const b = app.store.businesses.get(rec.businessId);
    if (!b) throw notFound("business");
    const { paidFrom, paidUntil } = extendPaidPeriod(b, now, rec.days);
    rec.paidFrom = paidFrom;
    rec.paidUntil = paidUntil;
    b.paidPlan = paidPlan();
    b.paidUntil = paidUntil;
    if (b.trialEndsAt !== undefined && now < b.trialEndsAt) b.trialEndsAt = now;
    log.info("plan payment succeeded", { businessId: b.id, paymentId: id, paidUntil: new Date(paidUntil).toISOString() });
  } else {
    log.debug("plan payment canceled", { businessId: rec.businessId, paymentId: id });
  }
  return rec;
}

/** The protocol view of a Plan payment (the confirmation URL only while pending). */
export function planPaymentView(app: App, rec: PlanPaymentRec): S["PlanPayment"] {
  return view(rec, checkoutUrl(app, rec.id));
}
