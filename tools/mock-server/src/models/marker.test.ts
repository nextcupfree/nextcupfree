import { describe, expect, it } from "vitest";
import { pickMarker } from "./marker.ts";

describe("pickMarker", () => {
  it("returns an emoji and a two-digit number", () => {
    expect(pickMarker(new Set())).toMatch(/^\S+ [1-9]\d$/u);
  });

  it("avoids markers already in the feed", () => {
    const taken = new Set<string>();
    for (let i = 0; i < 200; i++) taken.add(pickMarker(new Set()));
    for (let i = 0; i < 50; i++) {
      const m = pickMarker(taken);
      expect(taken.has(m)).toBe(false);
    }
  });
});
