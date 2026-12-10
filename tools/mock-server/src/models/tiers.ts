// Loyalty tiers (docs/protocol.md «Уровни»): config checks, the tier value of a Customer, the level
// and the Tier bonus of an accrual.
import { invalid as invalidField } from "../platform/errors.ts";
import type { S } from "../store/store.ts";

const dayMs = 86_400_000;

type Config = { counters: Record<string, S["CounterConfig"]>; tiers?: S["TiersConfig"] | undefined };

/** Level ids unique, thresholds strictly increasing, bonuses not decreasing, `receipts` needs an `earn` counter. */
export function validateTiers(config: Config, prefix = ""): void {
  const tiers = config.tiers;
  if (!tiers) return;
  const invalid = (field: string, message: string) => invalidField(`${prefix}tiers.${field}`, message);
  if (tiers.basis === "receipts" && !Object.values(config.counters).some((c) => c.earn !== undefined)) {
    throw invalid("basis", "receipts need a counter with earn");
  }
  const ids = new Set<string>();
  tiers.levels.forEach((level, i) => {
    if (ids.has(level.id)) throw invalid(`levels.${i}.id`, `duplicate level id ${level.id}`);
    ids.add(level.id);
    const prev = tiers.levels[i - 1];
    if (!prev) return;
    if (level.threshold <= prev.threshold) throw invalid(`levels.${i}.threshold`, "thresholds must increase");
    if (level.bonusPercent < prev.bonusPercent) throw invalid(`levels.${i}.bonusPercent`, "bonusPercent must not decrease");
  });
}

/** An accrual counted in the tier value (kind `accrual` only). */
export type TierAccrual = { amount: number; receiptAmount?: number | undefined; createdAt: number };

/** Visits (number of accruals) or the sum of receipts (kopecks) over the rolling `periodDays` before `now`. */
export function tierValue(accruals: readonly TierAccrual[], basis: S["TiersConfig"]["basis"], periodDays: number, now: number): number {
  const from = now - periodDays * dayMs;
  const recent = accruals.filter((a) => a.createdAt > from && a.createdAt <= now);
  if (basis === "visits") return recent.length;
  return recent.reduce((sum, a) => sum + (a.receiptAmount ?? 0), 0);
}

/** The highest level reached by `value` (none below the first threshold) and the next one. */
export function tierOf(levels: readonly S["TierLevel"][], value: number): S["CustomerTier"] {
  let level: S["TierLevel"] | undefined;
  for (const l of levels) if (l.threshold <= value) level = l;
  const next = levels.find((l) => l.threshold > value);
  const out: S["CustomerTier"] = { level: level?.id ?? null, value };
  if (next) out.next = { level: next.id, threshold: next.threshold };
  return out;
}

/** The Tier bonus of an accrual of `amount` units, rounded down. */
export function tierBonus(amount: number, bonusPercent: number): number {
  return Math.floor((amount * bonusPercent) / 100);
}
