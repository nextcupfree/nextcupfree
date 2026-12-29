import { describe, expect, it } from "vitest";
import { staffTotals } from "./totals.ts";

describe("staffTotals", () => {
  it("makes one line per Staff member, the most sold first, and leaves forfeits out", () => {
    const rows = [
      ["stf_1", "use", 4, -5, 0],
      ["stf_2", "sale", 2, 20, 320000],
      ["stf_2", "undo", 1, 1, 0],
      ["stf_2", "refund", 1, -7, -112000],
      [null, "forfeit", 1, -3, 0],
    ];
    expect(staffTotals(rows)).toEqual([
      { staffId: "stf_2", sold: 2, soldAmount: 320000, used: 0, undone: 1, refunded: 112000 },
      { staffId: "stf_1", sold: 0, soldAmount: 0, used: 5, undone: 0, refunded: 0 },
    ]);
  });
});
