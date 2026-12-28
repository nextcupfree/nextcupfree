import { expect, it } from "vitest";
import { payback, type PaybackInput } from "./payback.ts";

/** 600 visits, 250 ₽ with a 65 % margin, a coffee that costs 60 ₽ for 6 Stamps, no fee; money in kopecks. */
const shop: PaybackInput = { visits: 600, receipt: 25_000, marginPercent: 65, rewardCost: 6_000, stamps: 6, fee: 0, replacesPurchase: true };

it("finds the extra visits that pay for the Rewards", () => {
  const cautious = payback(shop);
  expect(cautious.breakEven).toMatchObject({ visits: 178 });
  expect(cautious.breakEven?.percent).toBeCloseTo(29.6, 1);
  const extra = payback({ ...shop, replacesPurchase: false });
  expect(extra.breakEven).toMatchObject({ visits: 40 });
  expect(extra.breakEven?.percent).toBeCloseTo(6.6, 1);
});

it("breaks even exactly there: one visit fewer loses, that many do not", () => {
  const { breakEven } = payback(shop);
  const net = (visits: number) => payback({ ...shop, growthPercent: (visits / shop.visits) * 100 }).month!.net;
  expect(net(breakEven!.visits)).toBeGreaterThanOrEqual(0);
  expect(net(breakEven!.visits - 1)).toBeLessThan(0);
});

it("counts margin and costs, not only revenue", () => {
  const { month } = payback({ ...shop, growthPercent: 40, fee: 100_000 });
  // 240 extra visits; 840 / 6 = 140 Rewards at 60 ₽ + the lost 162,50 ₽ margin.
  expect(month).toEqual({ extraVisits: 240, extraRevenue: 6_000_000, extraMargin: 3_900_000, rewards: 140, rewardsCost: 3_115_000, net: 685_000 });
});

it("adds the fee to the break-even", () => {
  // 1 254,17 ₽ of profit in ten extra visits.
  expect(payback({ ...shop, fee: 125_417 }).breakEven!.visits).toBe(188);
});

it("never pays back when a Reward costs as much as its visits earn", () => {
  expect(payback({ ...shop, stamps: 1 }).breakEven).toBeNull();
  expect(payback({ ...shop, marginPercent: 0 }).breakEven).toBeNull();
  // Exactly equal: 6 visits earn 6 × 100 ₽, the Reward costs 600 ₽.
  expect(payback({ ...shop, marginPercent: 40, rewardCost: 60_000, replacesPurchase: false }).breakEven).toBeNull();
});

it("has no percentage without visits and needs nothing without costs", () => {
  expect(payback({ ...shop, visits: 0 }).breakEven).toEqual({ visits: 0, percent: undefined });
  expect(payback({ ...shop, rewardCost: 0, replacesPurchase: false }).breakEven).toEqual({ visits: 0, percent: 0 });
});

it("says nothing about a month without the expected growth", () => {
  expect(payback(shop).month).toBeUndefined();
  expect(payback({ ...shop, growthPercent: 0 }).month).toMatchObject({ extraVisits: 0, extraMargin: 0, net: -2_225_000 });
});
