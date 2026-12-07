// Redemption lifecycle: pending (5 minutes) → confirmed | cancelled | expired (ADR-0002).
import type { RedemptionRec } from "../store/store.ts";

export const redemptionTtlMs = 5 * 60 * 1000;

/** A pending redemption whose time is up. */
export function isDue(r: RedemptionRec, now: number): boolean {
  return r.status === "pending" && now >= r.expiresAt;
}
