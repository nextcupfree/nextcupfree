import { describe, expect, it } from "vitest";
import type { ProgramLike } from "../types.ts";
import { pointsCard } from "./card.ts";

const program: ProgramLike = {
  mechanic: "points",
  counters: { points: { carryOver: true, earn: { basisPoints: 500 }, spend: { maxPercent: 30 } } },
  rewards: [
    { id: "b", counter: "points", cost: 300, attrs: { public: { title: "Десерт" } } },
    { id: "a", counter: "points", cost: 150, attrs: { public: { title: "Капучино" } } },
    { id: "v", counter: "visits", cost: 5 },
  ],
};

describe("pointsCard", () => {
  it("lists the rewards of the counter cheapest first with progress", () => {
    expect(pointsCard(program, 200)).toEqual({
      balance: 200,
      discountPercent: 30,
      rewards: [
        { id: "a", title: "Капучино", cost: 150, reached: true, missing: 0 },
        { id: "b", title: "Десерт", cost: 300, reached: false, missing: 100 },
      ],
    });
  });

  it("has no discount without spend and is null without the counter", () => {
    const noSpend: ProgramLike = { ...program, counters: { points: { carryOver: true } } };
    expect(pointsCard(noSpend, 0)?.discountPercent).toBeUndefined();
    expect(pointsCard({ ...program, counters: {} }, 10)).toBeNull();
  });
});
