// Card imports (docs/protocol.md, «Перенос карт»): row checks, the amount limit and the status.
import type { S } from "../store/store.ts";
import { largestReward } from "./program.ts";

const dayMs = 86_400_000;

/** A Claim link works 90 days. */
export const cardImportTtlMs = 90 * dayMs;
/** Rows of one `cardImport.create`. */
export const maxImportRows = 1000;
/** Upper bound of an amount when the counter has carry-over or no rewards. */
export const maxImportAmount = 10_000;
/** Longest label after trimming. */
export const maxLabelLength = 80;
/** Hard limit of waiting Card imports per business, on every plan. */
export const cardImportsQuota = "cardImports.max";

export type CardImportStatus = S["CardImportStatus"];
export type RowProblem = { field: string; limit?: number };

/** The largest amount of one row: the dearest reward of the counter without carry-over, otherwise 10000. */
export function amountLimit(config: Pick<S["ProgramConfig"], "counters" | "rewards">, counter: string): number {
  const carryOver = config.counters[counter]?.carryOver === true;
  const dearest = largestReward(config.rewards, counter);
  return !carryOver && dearest !== undefined ? dearest : maxImportAmount;
}

/** The trimmed label; empty means none. */
export function labelOf(label: string | undefined): string | undefined {
  const trimmed = label?.trim();
  return trimmed ? trimmed : undefined;
}

/** The first problem of the rows in protocol order (count, then each row: amount, label); undefined when all are fine. */
export function checkRows(rows: readonly S["CardImportRow"][], limit: number): RowProblem | undefined {
  if (rows.length === 0 || rows.length > maxImportRows) return { field: "rows" };
  for (const [i, row] of rows.entries()) {
    if (!Number.isInteger(row.amount) || row.amount < 1 || row.amount > limit) return { field: `rows.${i}.amount`, limit };
    if ((labelOf(row.label)?.length ?? 0) > maxLabelLength) return { field: `rows.${i}.label` };
  }
  return undefined;
}

/** `claimed` once taken; otherwise `expired` from `expiresAt` on; otherwise `waiting`. */
export function statusOf(rec: { claimedAt?: number; expiresAt: number }, now: number): CardImportStatus {
  if (rec.claimedAt !== undefined) return "claimed";
  return now >= rec.expiresAt ? "expired" : "waiting";
}
