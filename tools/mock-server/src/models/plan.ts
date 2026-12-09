// Plans of the mock: every business is on the free plan (docs/protocol.md, "Квоты").
import type { S } from "../store/store.ts";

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
    },
  };
}

export function quotaOf(plan: S["Plan"], quota: string): number | undefined {
  return plan.quotas[quota];
}

/** Upload images, set a logo; the guest app shows the branding (docs/protocol.md, «Картинки и брендинг»). */
export const brandingFeature = "branding";

export function hasFeature(plan: S["Plan"], feature: string): boolean {
  return plan.features.includes(feature);
}

/** The free plan with test changes: `features` replace its features, `quotas` are merged (`/_test/businesses`). */
export function planWith(changes: S["TestBusinessInput"]["plan"]): S["Plan"] {
  const plan = freePlan();
  if (!changes) return plan;
  return {
    ...plan,
    features: changes.features ? [...changes.features] : plan.features,
    quotas: { ...plan.quotas, ...changes.quotas },
  };
}
