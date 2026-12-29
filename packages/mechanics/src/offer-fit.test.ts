import { describe, expect, it } from "vitest";
import { offerFit } from "./offer-fit.ts";
import type { ProgramLike } from "./types.ts";

const program = (counter: ProgramLike["counters"][string] = {}): Pick<ProgramLike, "counters" | "rewards"> => ({
  counters: { stamps: { maxPerOperation: 3, carryOver: false, ...counter } },
  rewards: [
    { id: "a", counter: "stamps", cost: 4 },
    { id: "b", counter: "stamps", cost: 6 },
  ],
});
const offer = (amount: number, counter = "stamps") => ({ counter, amount });

describe("offerFit", () => {
  it.each([
    [1, 2, { max: 2, sure: true }],
    [2, 2, { max: 2, sure: false }], // an accrual of 3 leaves room for 1
    [4, 3, { max: 1, sure: false }],
    [5, 1, { max: 0, sure: false }], // the accrual itself fills the card
    [7, 1, { max: 0, sure: false }],
  ])("balance %i, bonus %i", (balance, amount, fit) => {
    expect(offerFit(program(), balance, offer(amount))).toEqual(fit);
  });

  it("gives the whole bonus with carry-over and without Rewards", () => {
    expect(offerFit(program({ carryOver: true }), 6, offer(3))).toEqual({ max: 3, sure: true });
    expect(offerFit({ ...program(), rewards: [] }, 6, offer(3))).toEqual({ max: 3, sure: true });
  });

  it("is not sure when an accrual has no limit", () => {
    expect(offerFit({ ...program(), counters: { stamps: {} } }, 0, offer(1))).toEqual({ max: 1, sure: false });
  });

  it("is absent for a counter the Program no longer has", () => {
    expect(offerFit(program(), 0, offer(1, "coins"))).toBeUndefined();
  });
});
