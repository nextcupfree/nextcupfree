import { rewardTitle } from "../stamps/card.ts";
import type { ProgramLike } from "../types.ts";

/** Counter shown by the points mechanic. */
export const pointsCounter = "points";

export type PointsCardReward = {
  id: string;
  cost: number;
  /** `reward.attrs.public.title`, when set. */
  title?: string;
  reached: boolean;
  /** Points still missing; 0 when reached. */
  missing: number;
};

export type PointsCard = {
  balance: number;
  /** `spend.maxPercent` when points pay part of the receipt. */
  discountPercent?: number;
  /** The showcase: rewards of the counter, cheapest first. */
  rewards: PointsCardReward[];
};

/** Balance and showcase of the `points` counter, or `null` when the Program has no such counter. */
export function pointsCard(program: ProgramLike, balance: number): PointsCard | null {
  const counter = program.counters[pointsCounter];
  if (!Object.hasOwn(program.counters, pointsCounter) || !counter) return null;
  const units = Math.max(0, Math.trunc(balance));
  const rewards = program.rewards
    .filter((reward) => reward.counter === pointsCounter && reward.cost >= 1)
    .map((reward): PointsCardReward => {
      const title = rewardTitle(reward);
      return {
        id: reward.id,
        ...(title === undefined ? {} : { title }),
        cost: reward.cost,
        reached: units >= reward.cost,
        missing: Math.max(0, reward.cost - units),
      };
    })
    .sort((a, b) => a.cost - b.cost);
  return { balance: units, ...(counter.spend ? { discountPercent: counter.spend.maxPercent } : {}), rewards };
}
