import { describe, expect, it } from "vitest";
import { allDefinitions, layout, reportDefinitions } from "./index.ts";

describe("report definitions", () => {
  it("loads the definitions next to package.json", () => {
    expect(allDefinitions.map((d) => d.id)).toContain("customers");
    expect(allDefinitions.every((d) => d.title.ru && d.title.en)).toBe(true);
  });

  it("has unique ids", () => {
    const ids = allDefinitions.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lays out every definition exactly once", () => {
    expect([...layout].sort()).toEqual(allDefinitions.map((d) => d.id).sort());
    expect(new Set(layout).size).toBe(layout.length);
    expect(reportDefinitions.map((d) => d.id)).toEqual(layout);
  });

  it("gives every ratio a denominator and leaves the time zone to the app", () => {
    for (const d of allDefinitions) {
      if (d.view.type === "ratio") expect(d.denominator, d.id).toBeDefined();
      expect(d.query.timeZone, d.id).toBeUndefined();
      expect(d.denominator?.timeZone, d.id).toBeUndefined();
    }
  });
});
