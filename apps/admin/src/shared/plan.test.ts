import { describe, expect, it } from "vitest";
import { business } from "../test-utils.tsx";
import { broadcastScheduled, broadcastSegments, hasFeature } from "./plan.ts";

describe("hasFeature", () => {
  it("is false on the free plan", () => {
    expect(hasFeature(business, broadcastSegments)).toBe(false);
    expect(hasFeature(business, broadcastScheduled)).toBe(false);
  });

  it("reads the plan features", () => {
    const paid = { plan: { ...business.plan, features: [broadcastSegments] } };
    expect(hasFeature(paid, "broadcasts.segments")).toBe(true);
    expect(hasFeature(paid, "broadcasts.scheduled")).toBe(false);
  });
});
