import { describe, expect, it } from "vitest";
import { feedbackPath, filterParams, listFilter, readFilters } from "./filters.ts";

const read = (search: string) => readFilters(new URLSearchParams(search));

describe("readFilters", () => {
  it("reads every filter and writes the same address", () => {
    const filters = read("staff=stf_1&location=loc_1&status=open&rating=low");
    expect(filters).toEqual({ rating: "low", status: "open", location: "loc_1", staff: "stf_1" });
    expect(filterParams(filters).toString()).toBe("rating=low&status=open&location=loc_1&staff=stf_1");
    expect(feedbackPath(filters)).toBe("/feedback?rating=low&status=open&location=loc_1&staff=stf_1");
    expect(feedbackPath()).toBe("/feedback");
  });

  it.each(["", "rating=6", "rating=LOW", "rating=toString", "status=new", "location=", "staff=a%20b", `staff=${"a".repeat(65)}`, "page=2"])("ignores %j", (search) => {
    expect(read(search)).toEqual({});
  });
});

describe("listFilter", () => {
  it.each([
    ["rating=low", { field: "rating", op: "lte", value: 3 }],
    ["rating=high", { field: "rating", op: "gt", value: 3 }],
    ["rating=2", { field: "rating", op: "eq", value: 2 }],
    ["status=unread", { field: "readAt", op: "exists", value: false }],
    ["status=open", { field: "resolvedAt", op: "exists", value: false }],
    ["status=resolved", { field: "resolvedAt", op: "exists", value: true }],
    ["location=loc_1", { field: "locationId", op: "eq", value: "loc_1" }],
    ["staff=stf_1", { field: "staffId", op: "eq", value: "stf_1" }],
  ])("%s", (search, filter) => {
    expect(listFilter(read(search))).toEqual([filter]);
  });

  it("joins them", () => {
    expect(listFilter(read("rating=low&status=open&staff=stf_1"))).toHaveLength(3);
    expect(listFilter({})).toEqual([]);
  });
});
