// Accrual limits of a counter, checked in the protocol order:
// maxPerOperation → carryOver → cooldownMinutes → maxPerDay (first violation wins).
import { Failure } from "../platform/errors.ts";
import type { S } from "../store/store.ts";
import { largestReward } from "./program.ts";

const dayMs = 24 * 3600 * 1000;

export type LimitInput = {
  config: S["CounterConfig"];
  rewards: S["Reward"][];
  counter: string;
  balance: number;
  amount: number;
  /** Staff accruals (kind `accrual`) of this Customer, program and counter. Welcome Stamps do not count. */
  history: ReadonlyArray<{ amount: number; createdAt: number }>;
  now: number;
};

/** `LIMIT_EXCEEDED` with the limit and what it still allows. */
export function exceeded(limit: string, allowed: number, retryAfterSeconds?: number): Failure {
  const details: Record<string, unknown> = { limit, allowed };
  if (retryAfterSeconds !== undefined) details["retryAfterSeconds"] = retryAfterSeconds;
  return new Failure("LIMIT_EXCEEDED", `limit ${limit} exceeded`, details);
}

export function checkAccrualLimits(i: LimitInput): void {
  const { config, amount, now } = i;

  if (config.maxPerOperation !== undefined && amount > config.maxPerOperation) {
    throw exceeded("maxPerOperation", config.maxPerOperation);
  }

  const cap = config.carryOver === true ? undefined : largestReward(i.rewards, i.counter);
  if (cap !== undefined && i.balance + amount > cap) {
    throw exceeded("carryOver", Math.max(0, cap - i.balance));
  }

  const cooldownMs = (config.cooldownMinutes ?? 0) * 60_000;
  if (cooldownMs > 0 && i.history.length > 0) {
    const last = Math.max(...i.history.map((h) => h.createdAt));
    if (now - last < cooldownMs) throw exceeded("cooldownMinutes", 0, Math.ceil((last + cooldownMs - now) / 1000));
  }

  if (config.maxPerDay !== undefined) checkPerDay("maxPerDay", config.maxPerDay, amount, i.history, now);
}

/** Refuses with `limit` when `history` of the last 24 hours and `amount` are above `max`. */
export function checkPerDay(limit: string, max: number, amount: number, history: LimitInput["history"], now: number): void {
  const window = history.filter((h) => h.createdAt > now - dayMs).sort((a, b) => a.createdAt - b.createdAt);
  const sum = window.reduce((acc, h) => acc + h.amount, 0);
  if (sum + amount <= max) return;
  // Waiting helps once enough of the oldest accruals leave the rolling window.
  let remaining = sum;
  let retry: number | undefined;
  if (amount <= max) {
    for (const h of window) {
      remaining -= h.amount;
      if (remaining + amount <= max) {
        retry = Math.max(1, Math.ceil((h.createdAt + dayMs - now) / 1000));
        break;
      }
    }
  }
  throw exceeded(limit, Math.max(0, max - sum), retry);
}
