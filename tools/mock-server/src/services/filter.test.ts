import { describe, expect, it } from "vitest";
import { page } from "./filter.ts";

describe("page", () => {
  it("walks the list by cursor", () => {
    const first = page([1, 2, 3], undefined, 2);
    expect(first.items).toEqual([1, 2]);
    expect(page([1, 2, 3], first.nextCursor, 2)).toEqual({ items: [3] });
  });

  it("refuses a cursor it did not issue", () => {
    for (const cursor of ["", "***", "LTE", "YWJj"]) expect(() => page([1], cursor, 1)).toThrow(/unknown cursor/);
  });
});
