import { describe, expect, it } from "vitest";
import type { RedemptionRec } from "../store/store.ts";
import { isDue, redemptionTtlMs } from "./redemption.ts";

describe("isDue", () => {
  const t0 = Date.parse("2026-12-07T12:00:00Z");
  const r = (status: RedemptionRec["status"]): RedemptionRec => ({
    id: "rdm_1", businessId: "b", customerId: "c", programId: "p", kind: "reward", rewardId: "r", counter: "stamps", cost: 6,
    status, requestedAt: t0, expiresAt: t0 + redemptionTtlMs,
  });

  it("expires a pending redemption after 5 minutes only", () => {
    expect(isDue(r("pending"), t0 + redemptionTtlMs - 1)).toBe(false);
    expect(isDue(r("pending"), t0 + redemptionTtlMs)).toBe(true);
    expect(isDue(r("confirmed"), t0 + 10 * redemptionTtlMs)).toBe(false);
    expect(isDue(r("cancelled"), t0 + 10 * redemptionTtlMs)).toBe(false);
  });
});
