import { describe, expect, it } from "vitest";
import { offerDeadline, validateOffer, withOfferLine } from "./offer.ts";

const program = { counters: { stamps: {} }, rewards: [{ id: "coffee", counter: "stamps", cost: 6 }] };

describe("offer terms", () => {
  it("accepts an amount below the cheapest reward", () => {
    expect(() => validateOffer(program, { counter: "stamps", amount: 5, validDays: 30 }, "offer")).not.toThrow();
  });

  it.each([
    [{ counter: "coins", amount: 1, validDays: 7 }, "offer.counter"],
    [{ counter: "stamps", amount: 0, validDays: 7 }, "offer.amount"],
    [{ counter: "stamps", amount: 6, validDays: 7 }, "offer.amount"],
    [{ counter: "stamps", amount: 1, validDays: 0 }, "offer.validDays"],
    [{ counter: "stamps", amount: 1, validDays: 31 }, "offer.validDays"],
  ])("refuses %o", (terms, field) => {
    expect(() => validateOffer(program, terms, "offer")).toThrow(expect.objectContaining({ details: expect.objectContaining({ field }) }));
  });
});

describe("offer deadline", () => {
  const now = Date.parse("2026-12-29T15:00:00Z");
  it("is the local midnight after the last day", () => {
    expect(new Date(offerDeadline(now, "Europe/Moscow", 7)).toISOString()).toBe("2027-01-05T21:00:00.000Z");
    // Already the 30th in Vladivostok.
    expect(new Date(offerDeadline(now, "Asia/Vladivostok", 7)).toISOString()).toBe("2027-01-06T14:00:00.000Z");
  });

  it("names the last day in the text", () => {
    const end = offerDeadline(now, "Europe/Moscow", 7);
    expect(withOfferLine("ru", "Ждём вас", 1, end, "Europe/Moscow")).toBe("Ждём вас\nБонус +1 к покупке. Последний день: 5 января.");
    expect(withOfferLine("en", "Ждём вас", 1, end, "Europe/Moscow")).toBe("Ждём вас\nBonus +1 with your purchase. Last day: 5 January.");
  });
});
