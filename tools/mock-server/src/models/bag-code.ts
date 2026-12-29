// Bag codes (docs/protocol.md, «Коды в пакет»): the status of a Code batch and the limits of a use.
import type { S } from "../store/store.ts";
import { checkPerDay, exceeded, type LimitInput } from "./limits.ts";
import { largestReward } from "./program.ts";

const dayMs = 86_400_000;

/** The codes of a batch work 90 days. */
export const codeBatchTtlMs = 90 * dayMs;
/** Codes of one `codeBatch.create`. */
export const maxBatchCodes = 480;
/** Unused codes of active batches per business, on every plan. */
export const bagCodesQuota = "bagCodes.max";
/** Codes a Customer may use per counter in 24 hours when the Program sets no `maxPerDay`. */
export const bagCodesPerDay = 5;

/** `cancelled` wins over `expired`; `expired` from `expiresAt` on. */
export function batchStatusOf(rec: { cancelledAt?: number; expiresAt: number }, now: number): S["CodeBatchStatus"] {
  if (rec.cancelledAt !== undefined) return "cancelled";
  return now >= rec.expiresAt ? "expired" : "active";
}

/**
 * Limits of one use in protocol order: `carryOver`, then `maxPerDay` over staff accruals and codes, or
 * `bagCodesPerDay` over codes when the Program sets no `maxPerDay`.
 */
export function checkBagCodeLimits(i: {
  config: S["CounterConfig"];
  rewards: S["Reward"][];
  counter: string;
  balance: number;
  accruals: LimitInput["history"];
  codes: LimitInput["history"];
  now: number;
}): void {
  const cap = i.config.carryOver === true ? undefined : largestReward(i.rewards, i.counter);
  if (cap !== undefined && i.balance + 1 > cap) throw exceeded("carryOver", 0);
  if (i.config.maxPerDay !== undefined) checkPerDay("maxPerDay", i.config.maxPerDay, 1, [...i.accruals, ...i.codes], i.now);
  else checkPerDay("bagCodesPerDay", bagCodesPerDay, 1, i.codes, i.now);
}
