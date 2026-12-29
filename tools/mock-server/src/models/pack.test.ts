import { describe, expect, it } from "vitest";
import { packTypeFields, packUsedTexts, suggestedRefund } from "./pack.ts";

const price = (amount: number) => ({ amount, currency: "RUB" as const });

describe("packTypeFields", () => {
  it("trims the title and keeps only the given fields", () => {
    expect(packTypeFields({ title: " 10 кофе ", units: 10, price: price(160000) })).toEqual({ title: "10 кофе", units: 10, price: 160000 });
    expect(packTypeFields({ active: false })).toEqual({});
  });

  it.each([
    ["title", { title: "  " }],
    ["units", { units: 1 }],
    ["units", { units: 101 }],
    ["price.amount", { price: price(100_000_001) }],
  ])("refuses a bad %s", (field, input) => {
    expect(() => packTypeFields(input)).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED", details: { field } }));
  });
});

describe("suggestedRefund", () => {
  it.each([
    [160000, 7, 10, 112000],
    [1000, 1, 3, 334],
    [1, 1, 100, 1],
    [100_000_000, 100, 100, 100_000_000],
  ])("%i kopecks, %i of %i left → %i", (p, left, units, want) => {
    expect(suggestedRefund({ price: p, left, units })).toBe(want);
  });
});

describe("packUsedTexts", () => {
  it.each([
    ["ru", "10 кофе: −1, осталось 7"],
    ["en", "10 кофе: −1, 7 left"],
    ["kk", "10 кофе: −1, қалғаны 7"],
    ["uz", "10 кофе: −1, qoldi 7"],
    ["de", "10 кофе: −1, noch 7"],
  ] as const)("%s", (locale, body) => {
    expect(packUsedTexts(locale, "Кофейня", { title: "10 кофе", left: 7 }, 1)).toEqual({ title: "Кофейня", body });
  });
});
