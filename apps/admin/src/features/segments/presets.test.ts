import { describe, expect, it } from "vitest";
import { fromQuery, toQuery } from "./presets.ts";

describe("segment presets", () => {
  it("turns each preset into a customers query", () => {
    expect(toQuery("all", 30)).toEqual({ dataset: "customers" });
    expect(toQuery("recent", 30)).toEqual({ dataset: "customers", filters: [{ field: "lastSeenAt", op: "gte", value: "-30d" }] });
    expect(toQuery("lapsed", 60)).toEqual({ dataset: "customers", filters: [{ field: "lastSeenAt", op: "lt", value: "-60d" }] });
    expect(toQuery("new", 7)).toEqual({ dataset: "customers", filters: [{ field: "createdAt", op: "gte", value: "-7d" }] });
  });

  it("reads a preset back from its query", () => {
    for (const preset of ["all", "recent", "lapsed", "new"] as const) {
      expect(fromQuery(toQuery(preset, 45))).toEqual({ preset, days: preset === "all" ? undefined : 45 });
    }
    expect(fromQuery({ dataset: "customers", filters: [] })).toEqual({ preset: "all", days: undefined });
  });

  it("calls any other query custom", () => {
    expect(fromQuery({ dataset: "customers", filters: [{ field: "pushReady", op: "eq", value: true }] })).toBe("custom");
    expect(fromQuery({ dataset: "customers", filters: [{ field: "lastSeenAt", op: "gte", value: "-2w" }] })).toBe("custom");
    expect(
      fromQuery({
        dataset: "customers",
        filters: [
          { field: "lastSeenAt", op: "gte", value: "-30d" },
          { field: "createdAt", op: "gte", value: "-30d" },
        ],
      }),
    ).toBe("custom");
    expect(fromQuery({ dataset: "operations" })).toBe("custom");
  });
});
