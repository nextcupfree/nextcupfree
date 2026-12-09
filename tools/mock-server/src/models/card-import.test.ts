import { describe, expect, it } from "vitest";
import { freePlan, paidPlan } from "./plan.ts";
import {
  amountLimit,
  cardImportTtlMs,
  cardImportsQuota,
  checkRows,
  labelOf,
  maxImportAmount,
  maxImportRows,
  statusOf,
} from "./card-import.ts";

const config = (carryOver: boolean | undefined, costs: number[]) => ({
  mechanic: "stamps",
  counters: { stamps: carryOver === undefined ? {} : { carryOver } },
  rewards: costs.map((cost, i) => ({ id: `r${i}`, counter: "stamps", cost })),
});

describe("amountLimit", () => {
  it("is the dearest reward of the counter without carry-over", () => {
    expect(amountLimit(config(false, [6, 10]), "stamps")).toBe(10);
    expect(amountLimit(config(undefined, [6]), "stamps")).toBe(6);
  });

  it("is 10000 with carry-over or without rewards", () => {
    expect(amountLimit(config(true, [6]), "stamps")).toBe(maxImportAmount);
    expect(amountLimit(config(false, []), "stamps")).toBe(maxImportAmount);
    expect(maxImportAmount).toBe(10_000);
  });
});

describe("labelOf", () => {
  it("trims and drops an empty label", () => {
    expect(labelOf("  Карта 101 ")).toBe("Карта 101");
    expect(labelOf("   ")).toBeUndefined();
    expect(labelOf(undefined)).toBeUndefined();
  });
});

describe("checkRows", () => {
  const ok = (n: number) => Array.from({ length: n }, () => ({ amount: 1 }));

  it("accepts 1 to 1000 rows", () => {
    expect(maxImportRows).toBe(1000);
    expect(checkRows(ok(1), 6)).toBeUndefined();
    expect(checkRows(ok(1000), 6)).toBeUndefined();
  });

  it("refuses no rows and more than 1000", () => {
    expect(checkRows([], 6)).toEqual({ field: "rows" });
    expect(checkRows(ok(1001), 6)).toEqual({ field: "rows" });
  });

  it("reports the first wrong part of the first wrong row", () => {
    expect(checkRows([{ amount: 1 }, { amount: 0 }, { amount: 99 }], 6)).toEqual({ field: "rows.1.amount", limit: 6 });
    expect(checkRows([{ amount: 7, label: "x".repeat(81) }], 6)).toEqual({ field: "rows.0.amount", limit: 6 });
    expect(checkRows([{ amount: 6, label: ` ${"x".repeat(81)} ` }], 6)).toEqual({ field: "rows.0.label" });
    expect(checkRows([{ amount: 1.5 }], 6)).toEqual({ field: "rows.0.amount", limit: 6 });
  });

  it("measures the label after trimming", () => {
    expect(checkRows([{ amount: 1, label: `  ${"x".repeat(80)}  ` }], 6)).toBeUndefined();
  });
});

describe("statusOf", () => {
  const expiresAt = 1_000_000;

  it("is claimed once taken, whatever the time", () => {
    expect(statusOf({ expiresAt, claimedAt: 5 }, expiresAt + 1)).toBe("claimed");
  });

  it("expires exactly at expiresAt", () => {
    expect(statusOf({ expiresAt }, expiresAt - 1)).toBe("waiting");
    expect(statusOf({ expiresAt }, expiresAt)).toBe("expired");
  });

  it("lasts 90 days", () => {
    expect(cardImportTtlMs).toBe(90 * 86_400_000);
  });
});

describe("cardImportsQuota", () => {
  it("is in the free and the paid plan", () => {
    expect(freePlan().quotas[cardImportsQuota]).toBe(10_000);
    expect(paidPlan().quotas[cardImportsQuota]).toBe(10_000);
  });
});
