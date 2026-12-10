import { describe, expect, it } from "vitest";
import { allowedDiscount, pointsForReceipt } from "./points.ts";

describe("pointsForReceipt", () => {
  it.for([
    [50000, 500, 25],
    [50099, 500, 25],
    [999, 1000, 0],
    [1000, 1000, 1],
    [100_000_000, 10_000, 1_000_000],
  ])("gives floor(%i × %i / 1e6) = %i", ([receipt, bp, points]) => {
    expect(pointsForReceipt(receipt ?? 0, bp ?? 0)).toBe(points);
  });
});

describe("allowedDiscount", () => {
  it.for([
    [80000, 30, 240],
    [999, 30, 2],
    [100, 1, 0],
    [100_000_000, 100, 1_000_000],
  ])("gives floor(%i × %i / 10000) = %i", ([receipt, percent, rubles]) => {
    expect(allowedDiscount(receipt ?? 0, percent ?? 0)).toBe(rubles);
  });
});
