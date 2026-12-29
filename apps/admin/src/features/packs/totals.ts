// What Cashiers did with Prepaid packs: rows of the `packEntries` report grouped by Staff member and kind.
import type { Client } from "@nextcupfree/sdk";
import type { Query } from "../../shared/types.ts";

export const periods = [7, 30, 90] as const;
export type Period = (typeof periods)[number];

/** Money in kopecks; `sold`, `soldAmount` and `used` include entries undone later. */
export type StaffTotals = { staffId: string; sold: number; soldAmount: number; used: number; undone: number; refunded: number };

/** Rows `[staffId, kind, count, sum:units, sum:amount]` → one line per Staff member, the most sold first. */
export function staffTotals(rows: readonly unknown[][]): StaffTotals[] {
  const byStaff = new Map<string, StaffTotals>();
  for (const [staffId, kind, count, units, amount] of rows) {
    // Only `forfeit` has no Staff member.
    if (typeof staffId !== "string") continue;
    const line = byStaff.get(staffId) ?? { staffId, sold: 0, soldAmount: 0, used: 0, undone: 0, refunded: 0 };
    byStaff.set(staffId, line);
    if (kind === "sale") {
      line.sold = Number(count);
      line.soldAmount = Number(amount);
    } else if (kind === "use") line.used = Math.abs(Number(units));
    else if (kind === "undo") line.undone = Number(count);
    else if (kind === "refund") line.refunded = Math.abs(Number(amount));
  }
  return [...byStaff.values()].sort((a, b) => b.soldAmount - a.soldAmount || b.used - a.used);
}

export async function loadStaffTotals(sdk: Client, period: Period): Promise<StaffTotals[]> {
  const query: Query = {
    dataset: "packEntries",
    dimensions: ["staffId", "kind"],
    measures: ["count", "sum:units", "sum:amount"],
    filters: [{ field: "createdAt", op: "gte", value: `-${period}d` }],
  };
  return staffTotals((await sdk.reports.query(query)).rows);
}

/** Units guests have paid for and not received yet: the sum of all entries. */
export async function loadOwed(sdk: Client): Promise<number> {
  const { rows } = await sdk.reports.query({ dataset: "packEntries", measures: ["sum:units"] });
  return Number(rows[0]?.[0] ?? 0);
}
