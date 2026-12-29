// Rows for the Accrual signals: report queries that return one row per Accrual or Scan with its exact time
// (`id` as a dimension, `min:createdAt` as a measure).
import type { Client } from "@nextcupfree/sdk";
import { rowsSince } from "../../shared/all-rows.ts";
import type { Query, QueryFilter } from "../../shared/types.ts";
import { scanBeforeMs, type Accrual, type Scan } from "./signals.ts";

export const periods = [7, 30] as const;
export type Period = (typeof periods)[number];

export type AccrualDetails = Accrual & { registerId: string | null; amount: number | null; receiptAmount: number | null };

const dayMs = 24 * 60 * 60_000;

type Rows = { accruals: Accrual[]; scans: Scan[] };

/**
 * Accruals of the period made by Staff members other than `meId`, and the Scans around them.
 * `null` when the server cannot return them all: signals over a part of the rows would be wrong.
 */
export async function loadRows(sdk: Client, { period, meId, now }: { period: Period; meId: string; now: number }): Promise<Rows | null> {
  const from = now - period * dayMs;
  const filters: QueryFilter[] = [
    { field: "kind", op: "eq", value: "accrual" },
    { field: "staffId", op: "neq", value: meId },
  ];
  // A query has at most three dimensions, so the Program of an Accrual comes from the filter.
  const programs = await sdk.reports.query({ dataset: "operations", dimensions: ["programId"], measures: ["count"], filters: [...filters, { field: "createdAt", op: "gte", value: new Date(from).toISOString() }] });
  const accruals: Accrual[] = [];
  for (const [programId] of programs.rows) {
    const query: Query = {
      dataset: "operations",
      dimensions: ["id", "staffId", "customerId"],
      measures: ["min:createdAt"],
      filters: [...filters, { field: "programId", op: "eq", value: programId }],
    };
    const rows = await rowsSince(sdk, query, from, now);
    if (!rows) return null;
    for (const [id, staffId, customerId, at] of rows) {
      accruals.push({ id: String(id), staffId: String(staffId), customerId: String(customerId), programId: String(programId), at: Date.parse(String(at)) });
    }
  }
  // After the Accruals: the Scan of an Accrual made meanwhile is then never missing.
  const scans = await rowsSince(sdk, { dataset: "scans", dimensions: ["id", "customerId"], measures: ["min:createdAt"] }, from - scanBeforeMs, now);
  return scans && { accruals, scans: scans.map(([, customerId, at]) => ({ customerId: String(customerId), at: Date.parse(String(at)) })) };
}

/** What the list of a signal shows about each Accrual. */
export async function loadAccrualDetails(sdk: Client, accruals: readonly Accrual[]): Promise<AccrualDetails[]> {
  const { rows } = await sdk.reports.query({
    dataset: "operations",
    dimensions: ["id", "registerId"],
    measures: ["sum:amount", "sum:receiptAmount"],
    filters: [{ field: "id", op: "in", value: accruals.map((a) => a.id) }],
  });
  const byId = new Map(rows.map((row) => [row[0], row]));
  const numberOf = (value: unknown) => (typeof value === "number" ? value : null);
  return accruals.map((accrual) => {
    const [, registerId, amount, receiptAmount] = byId.get(accrual.id) ?? [];
    return { ...accrual, registerId: typeof registerId === "string" ? registerId : null, amount: numberOf(amount), receiptAmount: numberOf(receiptAmount) };
  });
}
