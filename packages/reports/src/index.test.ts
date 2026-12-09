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

  it("counts the Reminders sent in the last 30 days after the subscribers", () => {
    const d = allDefinitions.find((x) => x.id === "reminders-sent");
    expect(d?.query).toEqual({
      dataset: "notifications",
      measures: ["count"],
      filters: [
        { field: "kind", op: "in", value: ["reminder.almostThere", "reminder.rewardWaiting", "reminder.winBack"] },
        { field: "createdAt", op: "gte", value: "-30d" },
      ],
    });
    expect(d?.view).toEqual({ type: "number", y: "count" });
    expect(layout.indexOf("reminders-sent")).toBe(layout.indexOf("subscribers") + 1);
  });

  it("gives every ratio a denominator and leaves the time zone to the app", () => {
    for (const d of allDefinitions) {
      if (d.view.type === "ratio") expect(d.denominator, d.id).toBeDefined();
      expect(d.query.timeZone, d.id).toBeUndefined();
      expect(d.denominator?.timeZone, d.id).toBeUndefined();
    }
  });
});
