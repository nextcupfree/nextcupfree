// Plans of the mock: the stored plan, the Trial and the effective plan
// (docs/protocol.md, «Тариф и пробный период», «Квоты»).
import type { S } from "../store/store.ts";

/** What the effective plan is computed from: the stored plan and the Trial, if started. */
export type PlanHolder = { plan: S["Plan"]; trialPlan?: S["Plan"]; trialEndsAt?: number };
export type TrialState = { status: S["Trial"]["status"]; endsAt?: number };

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
    },
  };
}

/** The paid plan template: every paid feature, no Location, Register, Program or yearly Broadcast quota. */
export function paidPlan(): S["Plan"] {
  return {
    id: "paid",
    features: ["broadcasts", "broadcasts.segments", "broadcasts.scheduled", "reminders", "reports.builder", "export", "branding"],
    quotas: { "broadcasts.perCustomerPerWeek": 2, "attrs.maxBytes": 4096, "images.max": 20, "cardImports.max": 10_000 },
  };
}

/** The Trial fields of a business started at `now`: a copy of the paid template as `trial`. */
export function startTrialPlan(now: number): { trialPlan: S["Plan"]; trialEndsAt: number } {
  return { trialPlan: { ...paidPlan(), id: "trial" }, trialEndsAt: now + trialDays * dayMs };
}

const trialLasts = (b: PlanHolder, now: number): boolean =>
  b.plan.id === "free" && b.trialPlan !== undefined && b.trialEndsAt !== undefined && now < b.trialEndsAt;

/** The plan every check uses: a paid stored plan wins; a free one is replaced by the Trial while it lasts. */
export function effectivePlan(b: PlanHolder, now: number): S["Plan"] {
  return trialLasts(b, now) && b.trialPlan ? b.trialPlan : b.plan;
}

/** `business.trial` as the protocol shows it (`endsAt` in ms). */
export function trialOf(b: PlanHolder, now: number): TrialState {
  if (b.plan.id !== "free") return { status: "unavailable" };
  if (b.trialEndsAt === undefined) return { status: "available" };
  return { status: trialLasts(b, now) ? "active" : "ended", endsAt: b.trialEndsAt };
}

export function quotaOf(plan: S["Plan"], quota: string): number | undefined {
  return plan.quotas[quota];
}

/** Upload images, set a logo; the guest app shows the branding (docs/protocol.md, «Картинки и брендинг»). */
export const brandingFeature = "branding";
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
