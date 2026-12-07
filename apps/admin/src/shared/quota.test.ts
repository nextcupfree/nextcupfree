import { describe, expect, it } from "vitest";
import { quotaLeft, quotaLimit } from "./quota.ts";

const business = { plan: { features: [], quotas: { "locations.max": 1, "registers.max": 2 } } };

describe("quota", () => {
  it("counts what is left and never goes below zero", () => {
    expect(quotaLeft(business, "locations.max", 0)).toBe(1);
    expect(quotaLeft(business, "locations.max", 1)).toBe(0);
    expect(quotaLeft(business, "registers.max", 5)).toBe(0);
  });

  it("treats a missing quota as unlimited", () => {
    expect(quotaLimit(business, "programs.max")).toBeUndefined();
    expect(quotaLeft(business, "programs.max", 100)).toBeUndefined();
  });
});
