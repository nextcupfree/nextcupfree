// Plan quotas (`business.plan.quotas`, e.g. "locations.max"): the UI locks "Add" before the server refuses.
import type { Business } from "./types.ts";

export type QuotaKey = "locations.max" | "registers.max" | "programs.max" | "images.max" | "partners.max";

/** The limit, or `undefined` when the plan sets none. */
export function quotaLimit(business: Pick<Business, "plan">, key: QuotaKey): number | undefined {
  const limit = business.plan.quotas[key];
  return typeof limit === "number" ? limit : undefined;
}

/** How many more may be created; `undefined` = unlimited. */
export function quotaLeft(business: Pick<Business, "plan">, key: QuotaKey, count: number): number | undefined {
  const limit = quotaLimit(business, key);
  return limit === undefined ? undefined : Math.max(0, limit - count);
}
