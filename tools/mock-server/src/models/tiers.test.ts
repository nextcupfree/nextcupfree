import { describe, expect, it } from "vitest";
import { tierBonus, tierOf, tierValue, validateTiers } from "./tiers.ts";

const day = 86_400_000;
const now = Date.parse("2026-12-10T12:00:00Z");
const at = (daysAgo: number) => now - daysAgo * day;
const levels = [
  { id: "silver", threshold: 2, bonusPercent: 50 },
  { id: "gold", threshold: 4, bonusPercent: 100 },
];
const counters = { stamps: {}, points: { carryOver: true, earn: { basisPoints: 500 } } };

describe("validateTiers", () => {
  it("accepts increasing thresholds and non-decreasing bonuses", () => {
    expect(() => validateTiers({ counters, tiers: { basis: "visits", periodDays: 30, levels } })).not.toThrow();
    const flat = [levels[0]!, { ...levels[1]!, bonusPercent: 50 }];
    expect(() => validateTiers({ counters, tiers: { basis: "visits", periodDays: 30, levels: flat } })).not.toThrow();
    expect(() => validateTiers({ counters })).not.toThrow();
  });

  it.each([
    ["a duplicate id", [levels[0]!, { ...levels[1]!, id: "silver" }], "tiers.levels.1.id"],
    ["an equal threshold", [levels[0]!, { ...levels[1]!, threshold: 2 }], "tiers.levels.1.threshold"],
    ["a falling bonus", [levels[0]!, { ...levels[1]!, bonusPercent: 10 }], "tiers.levels.1.bonusPercent"],
  ])("refuses %s", (_name, bad, field) => {
    expect(() => validateTiers({ counters, tiers: { basis: "visits", periodDays: 30, levels: bad } }, "")).toThrow(
      expect.objectContaining({ code: "VALIDATION_FAILED", details: { field } }),
    );
  });

  it("needs a Cashback counter for receipts", () => {
    expect(() => validateTiers({ counters: { stamps: {} }, tiers: { basis: "receipts", periodDays: 30, levels } })).toThrow(
      expect.objectContaining({ details: { field: "tiers.basis" } }),
    );
    expect(() => validateTiers({ counters, tiers: { basis: "receipts", periodDays: 30, levels } })).not.toThrow();
  });
});

describe("tierValue", () => {
  const accruals = [
    { amount: 1, createdAt: at(40) },
    { amount: 2, receiptAmount: 50_000, createdAt: at(29.9) },
    { amount: 1, receiptAmount: 10_000, createdAt: at(0) },
  ];

  it("counts visits of the rolling period", () => {
    expect(tierValue(accruals, "visits", 30, now)).toBe(2);
    expect(tierValue(accruals, "visits", 60, now)).toBe(3);
  });

  it("sums receipts of the rolling period, ignoring accruals without one", () => {
    expect(tierValue(accruals, "receipts", 30, now)).toBe(60_000);
  });

  it("drops an accrual exactly periodDays old", () => {
    expect(tierValue([{ amount: 1, createdAt: at(30) }], "visits", 30, now)).toBe(0);
  });
});

describe("tierOf", () => {
  it("has no level below the first threshold and names the next", () => {
    expect(tierOf(levels, 1)).toEqual({ level: null, value: 1, next: { level: "silver", threshold: 2 } });
  });

  it("takes the highest reached level", () => {
    expect(tierOf(levels, 3)).toEqual({ level: "silver", value: 3, next: { level: "gold", threshold: 4 } });
    expect(tierOf(levels, 9)).toEqual({ level: "gold", value: 9 });
  });
});

describe("tierBonus", () => {
  it("rounds down", () => {
    expect(tierBonus(1, 50)).toBe(0);
    expect(tierBonus(3, 50)).toBe(1);
    expect(tierBonus(2, 100)).toBe(2);
    expect(tierBonus(25, 150)).toBe(37);
  });
});
