import { describe, expect, it } from "vitest";
import { feedbackNote, feedbackText, orderedReasons } from "./feedback.ts";

describe("feedbackText", () => {
  it("trims and keeps line breaks", () => {
    expect(feedbackText("  Вкусно,\r\nно долго \n")).toBe("Вкусно,\r\nно долго");
  });

  it("drops empty text", () => {
    expect(feedbackText(undefined)).toBeUndefined();
    expect(feedbackText("  \n ")).toBeUndefined();
  });

  it("allows 1000 characters after trimming", () => {
    expect(feedbackText(` ${"я".repeat(1000)} `)).toHaveLength(1000);
    expect(() => feedbackText("я".repeat(1001))).toThrow(expect.objectContaining({ details: { field: "text" } }));
  });

  it("counts characters, not UTF-16 units", () => {
    expect(feedbackText("🙂".repeat(1000))).toHaveLength(2000);
    expect(() => feedbackText("🙂".repeat(1001))).toThrow(/1000/);
  });

  it("refuses control characters other than line breaks", () => {
    expect(() => feedbackText("a\tb")).toThrow();
    expect(() => feedbackText("bell\u0007")).toThrow(expect.objectContaining({ details: { field: "text" } }));
    expect(() => feedbackText("nul\u0000")).toThrow();
  });
});

describe("orderedReasons", () => {
  it("keeps the protocol order", () => {
    expect(orderedReasons(["price", "taste", "speed"])).toEqual(["taste", "speed", "price"]);
    expect(orderedReasons(undefined)).toEqual([]);
    expect(orderedReasons([])).toEqual([]);
  });

  it.each([[["music"], "reasons.0"], [["taste", "taste"], "reasons.1"]])("refuses %j", (raw, field) => {
    expect(() => orderedReasons(raw)).toThrow(expect.objectContaining({ details: { field } }));
  });
});

describe("feedbackNote", () => {
  it("trims, and null removes it", () => {
    expect(feedbackNote(" Позвонили\n")).toBe("Позвонили");
    expect(feedbackNote(null)).toBeUndefined();
  });

  it.each(["", " \n ", "я".repeat(1001), "bell\u0007"])("refuses a bad note", (raw) => {
    expect(() => feedbackNote(raw)).toThrow(expect.objectContaining({ details: { field: "note" } }));
  });
});
