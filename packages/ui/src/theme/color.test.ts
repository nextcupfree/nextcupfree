import { describe, expect, it } from "vitest";
import { accentPalette, contrastRatio, parseHexColor } from "./color.ts";

describe("parseHexColor", () => {
  it("parses short and long forms", () => {
    expect(parseHexColor("#fff")).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseHexColor(" #6B3E26 ")).toEqual({ r: 107, g: 62, b: 38 });
  });

  it.each(["red", "#12345", "#ggg", "", "6B3E26"])("rejects %j", (input) => {
    expect(parseHexColor(input)).toBeNull();
  });
});

describe("contrastRatio", () => {
  it("matches WCAG reference values", () => {
    expect(contrastRatio("#000", "#fff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
    expect(contrastRatio("#fff", "#fff")).toBe(1);
  });

  it("throws on an invalid color", () => {
    expect(() => contrastRatio("nope", "#fff")).toThrow(TypeError);
  });
});

describe("accentPalette", () => {
  it("accepts the default coffee accent with white text", () => {
    expect(accentPalette("#6B3E26")).toEqual({ accent: "#6b3e26", onAccent: "#ffffff" });
  });

  it("uses black text on a mid-light accent", () => {
    expect(accentPalette("#E07A1F")).toEqual({ accent: "#e07a1f", onAccent: "#000000" });
  });

  it.each(["#FFFF00", "#ffffff", "#ddd"])("rejects %s (too light on white)", (input) => {
    expect(accentPalette(input)).toBeNull();
  });

  it.each(["red", "#12345"])("rejects invalid %j", (input) => {
    expect(accentPalette(input)).toBeNull();
  });
});
