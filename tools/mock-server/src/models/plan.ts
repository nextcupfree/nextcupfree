// Plans of the mock: the stored plan, the Paid period, the Trial and the effective plan
// (docs/protocol.md, «Тариф и пробный период», «Оплата тарифа», «Квоты»).
import type { S } from "../store/store.ts";

/** What the effective plan is computed from: the stored plan, the Paid period and the Trial, if any. */
export type PlanHolder = { plan: S["Plan"]; paidPlan?: S["Plan"]; paidUntil?: number; trialPlan?: S["Plan"]; trialEndsAt?: number };
export type TrialState = { status: S["Trial"]["status"]; endsAt?: number };
export type PaidPeriodState = { status: S["PaidPeriod"]["status"]; endsAt?: number };

/** Days the Trial lasts (14 × 24 h). */
export const trialDays = 14;
const dayMs = 86_400_000;

export function freePlan(): S["Plan"] {
  return {
    id: "free",
    features: [],
    quotas: {
      "locations.max": 1,
      "registers.max": 2,
      "programs.max": 1,
      "broadcasts.perCustomerPerYear": 1,
      "broadcasts.perCustomerPerWeek": 2,
      "attrs.maxBytes": 4096,
      "images.max": 20,
      "cardImports.max": 10_000,
      "bagCodes.max": 5000,
      "partners.max": 2,
    },
  };
}

/** The paid plan template: every paid feature, no Location, Register, Program or yearly Broadcast quota. */
export function paidPlan(): S["Plan"] {
  return {
    id: "paid",
    features: ["broadcasts", "broadcasts.segments", "broadcasts.scheduled", "reminders", "reports.builder", "export", "branding", "referrals", "tiers", "happyHours", "birthday", "surveys"],
    quotas: { "broadcasts.perCustomerPerWeek": 2, "attrs.maxBytes": 4096, "images.max": 20, "cardImports.max": 10_000, "bagCodes.max": 5000, "partners.max": 10 },
  };
}

/** The Trial fields of a business started at `now`: a copy of the paid template as `trial`. */
export function startTrialPlan(now: number): { trialPlan: S["Plan"]; trialEndsAt: number } {
  return { trialPlan: { ...paidPlan(), id: "trial" }, trialEndsAt: now + trialDays * dayMs };
}

const operatorPlan = (b: PlanHolder): boolean => b.plan.id !== "free";

const paidLasts = (b: PlanHolder, now: number): boolean => b.paidPlan !== undefined && b.paidUntil !== undefined && now < b.paidUntil;

const trialLasts = (b: PlanHolder, now: number): boolean => b.trialPlan !== undefined && b.trialEndsAt !== undefined && now < b.trialEndsAt;

/**
 * The plan every check uses, in this order: a stored plan the operator assigned (not `free`),
 * the paid plan while the Paid period lasts, the trial plan while the Trial lasts, the stored plan.
 */
export function effectivePlan(b: PlanHolder, now: number): S["Plan"] {
  if (operatorPlan(b)) return b.plan;
  if (paidLasts(b, now) && b.paidPlan) return b.paidPlan;
  if (trialLasts(b, now) && b.trialPlan) return b.trialPlan;
  return b.plan;
}

/** `business.trial` as the protocol shows it (`endsAt` in ms): never again once a Plan payment succeeded. */
export function trialOf(b: PlanHolder, now: number): TrialState {
  if (operatorPlan(b) || b.paidUntil !== undefined) return { status: "unavailable" };
  if (b.trialEndsAt === undefined) return { status: "available" };
  return { status: trialLasts(b, now) ? "active" : "ended", endsAt: b.trialEndsAt };
}

/** `business.paidPeriod` as the protocol shows it (`endsAt` in ms). */
export function paidPeriodOf(b: PlanHolder, now: number): PaidPeriodState {
  if (b.paidUntil === undefined) return { status: "none" };
  return { status: now < b.paidUntil ? "active" : "ended", endsAt: b.paidUntil };
}

/** How far ahead the Owner may prepay: a Plan payment is refused when the Paid period ends later than this. */
export const prepayHorizonDays = 365;

export function tooFarAhead(b: PlanHolder, now: number): boolean {
  return b.paidUntil !== undefined && b.paidUntil - now > prepayHorizonDays * dayMs;
}

/** The period a succeeded Plan payment buys: from the end of the current Paid period, or from now. */
export function extendPaidPeriod(b: PlanHolder, now: number, days: number): { paidFrom: number; paidUntil: number } {
  const paidFrom = Math.max(now, b.paidUntil ?? now);
  return { paidFrom, paidUntil: paidFrom + days * dayMs };
}

/** Plan offers from `MOCK_PLAN_OFFERS`: `<id>:<days>:<amount in kopecks>`, comma separated; empty = online payment off. */
export function parsePlanOffers(value: string): S["PlanOffer"][] {
  const offers = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((item): S["PlanOffer"] => {
      const [id = "", days = "", amount = ""] = item.split(":");
      const d = Number(days);
      const a = Number(amount);
      if (!/^[a-z0-9-]+$/.test(id) || !Number.isInteger(d) || d < 1 || !Number.isInteger(a) || a < 1) {
        throw new Error(`MOCK_PLAN_OFFERS: expected <id>:<days>:<amount>, got "${item}"`);
      }
      return { id, days: d, price: { amount: a, currency: "RUB" } };
    });
  if (new Set(offers.map((o) => o.id)).size !== offers.length) throw new Error("MOCK_PLAN_OFFERS: offer ids must be unique");
  return offers;
}

/** Development offers: placeholder prices, the real ones are set by the service operator. */
export const defaultPlanOffers = "month:30:99000,year:365:990000";

export function quotaOf(plan: S["Plan"], quota: string): number | undefined {
  return plan.quotas[quota];
}

/** Upload images, set a logo; the guest app shows the branding (docs/protocol.md, «Картинки и брендинг»). */
export const brandingFeature = "branding";
export const referralsFeature = "referrals";
export const tiersFeature = "tiers";
export const happyHoursFeature = "happyHours";
export const birthdayFeature = "birthday";
/** Surveys: create and start them, guests answer, Survey rewards and invitations (ADR-0014). */
export const surveysFeature = "surveys";
/** Send Broadcasts at all; checked on send and again at delivery. */
export const broadcastsFeature = "broadcasts";
/** The server sends Reminders. */
export const remindersFeature = "reminders";

export function hasFeature(plan: S["Plan"], feature: string): boolean {
  return plan.features.includes(feature);
}

/** The free plan with test changes: `id` replaces its id, `features` replace its features, `quotas` are merged (`/_test/businesses`). */
export function planWith(changes: S["TestBusinessInput"]["plan"]): S["Plan"] {
  const plan = freePlan();
  if (!changes) return plan;
  return {
    ...plan,
    ...(changes.id !== undefined ? { id: changes.id } : {}),
    features: changes.features ? [...changes.features] : plan.features,
    quotas: { ...plan.quotas, ...changes.quotas },
  };
}
