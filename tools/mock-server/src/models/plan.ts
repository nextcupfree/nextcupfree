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
    },
  };
}

export function quotaOf(plan: S["Plan"], quota: string): number | undefined {
  return plan.quotas[quota];
}
