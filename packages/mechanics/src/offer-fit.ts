import type { ProgramLike } from "./types.ts";

export type OfferFit = {
  /** The most units the next accrual can add; 0 when even the smallest accrual leaves no room. */
  max: number;
  /** The whole bonus fits after an accrual of any allowed size (other server bonuses aside). */
  sure: boolean;
};

/**
 * How much of a Personal offer the next accrual adds. Without carry-over the server cuts the bonus to the room
 * left under the largest Reward after the accrual. Undefined when the Program no longer has the counter: the offer is skipped.
 */
export function offerFit(program: Pick<ProgramLike, "counters" | "rewards">, balance: number, offer: { counter: string; amount: number }): OfferFit | undefined {
  const counter = Object.hasOwn(program.counters, offer.counter) ? program.counters[offer.counter] : undefined;
  if (!counter) return undefined;
  const costs = program.rewards.filter((r) => r.counter === offer.counter).map((r) => r.cost);
  if (counter.carryOver === true || costs.length === 0) return { max: offer.amount, sure: true };
  const room = Math.max(...costs) - balance;
  return {
    max: Math.max(0, Math.min(offer.amount, room - 1)),
    sure: counter.maxPerOperation !== undefined && counter.maxPerOperation + offer.amount <= room,
  };
}
