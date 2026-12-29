import { describe, expect, it } from "vitest";
import { docsProgram, pointsProgram } from "../test-utils.tsx";
import { newOffer, offerAmountRange, offerErrors, offerField, offerLastDay, toOffer } from "./offer-terms.ts";

const program = docsProgram();

describe("offer terms", () => {
  it("start with one unit of the main counter for a week", () => {
    expect(newOffer(program)).toEqual({ counter: "stamps", amount: 1, validDays: 7 });
    expect(newOffer(pointsProgram()).counter).toBe("points");
  });

  it("keep the bonus below the cheapest reward of the counter", () => {
    expect(offerAmountRange(program, "stamps")).toEqual({ min: 1, max: 5 });
    expect(offerAmountRange({ ...program, rewards: [] }, "stamps").max).toBe(1000);
    expect(offerAmountRange({ ...program, rewards: [{ id: "r", counter: "stamps", cost: 1 }] }, "stamps").max).toBe(0);
  });

  it.each([
    [{ counter: "stamps", amount: 5, validDays: 30 }, {}],
    [{ counter: "coins", amount: 1, validDays: 7 }, { counter: true }],
    [{ counter: "stamps", amount: 6, validDays: 31 }, { amount: true, validDays: true }],
    [{ counter: "stamps", amount: undefined, validDays: 0 }, { amount: true, validDays: true }],
    [{ counter: "stamps", amount: 1.5, validDays: 7 }, { amount: true }],
  ])("checks %o", (offer, errors) => {
    expect(offerErrors(offer, program)).toEqual(errors);
  });

  it("become the protocol block only when complete", () => {
    expect(toOffer({ counter: "stamps", amount: 2, validDays: 3 })).toEqual({ counter: "stamps", amount: 2, validDays: 3 });
    expect(toOffer({ counter: "stamps", amount: undefined, validDays: 3 })).toBeUndefined();
  });

  it("map a refused field", () => {
    expect(offerField("offer.amount", "offer")).toBe("amount");
    expect(offerField("reminders.winBack.offer.validDays", "reminders.winBack.offer")).toBe("validDays");
    expect(offerField("offer.programId", "offer")).toBeUndefined();
    expect(offerField("title", "offer")).toBeUndefined();
  });

  it("count the last day from the day of sending", () => {
    const last = offerLastDay(new Date(2026, 11, 29, 23, 59).getTime(), 7);
    expect([last.getFullYear(), last.getMonth(), last.getDate()]).toEqual([2027, 0, 5]);
  });
});
