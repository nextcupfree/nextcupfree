import type { ProgramLike, RewardLike } from "../types.ts";

/** Counter shown by the stamps mechanic. */
export const stampsCounter = "stamps";

export type StampCardReward = {
  id: string;
  cost: number;
  /** `reward.attrs.public.title`, when set. */
  title?: string;
  reached: boolean;
};

export type StampCard = {
  /** Cells on the card: the largest reward cost of the counter. */
  slots: number;
  /** Filled cells: `min(balance, slots)`. */
  filled: number;
  /** Stamps beyond the card (carry-over to the next card). */
  extra: number;
  /** Rewards of the counter, cheapest first. */
  rewards: StampCardReward[];
  /** The cheapest reward not reached yet. */
  next?: { reward: StampCardReward; missing: number };
};

/** Owner-entered reward title (`attrs.public.title`), if it is a non-empty string. */
export function rewardTitle(reward: RewardLike): string | undefined {
  const title = reward.attrs?.public?.["title"];
  return typeof title === "string" && title.trim() !== "" ? title : undefined;
}

/**
 * Card layout for a balance of the `stamps` counter, or `null` when the Program
 * has no such counter or no reward for it (the caller shows the fallback view).
 * Displays whatever balance the server returns, also beyond the card.
 */
export function stampCard(program: ProgramLike, balance: number): StampCard | null {
  if (!Object.hasOwn(program.counters, stampsCounter)) return null;
  const rewards = program.rewards.filter((reward) => reward.counter === stampsCounter && reward.cost >= 1);
  if (rewards.length === 0) return null;

  const units = Math.max(0, Math.trunc(balance));
  const cardRewards = rewards
    .map((reward): StampCardReward => {
      const title = rewardTitle(reward);
      return { id: reward.id, cost: reward.cost, ...(title === undefined ? {} : { title }), reached: units >= reward.cost };
    })
    .sort((a, b) => a.cost - b.cost);
  const slots = Math.max(...cardRewards.map((reward) => reward.cost));
  const nextReward = cardRewards.find((reward) => !reward.reached);

  return {
    slots,
    filled: Math.min(units, slots),
    extra: Math.max(0, units - slots),
    rewards: cardRewards,
    ...(nextReward ? { next: { reward: nextReward, missing: nextReward.cost - units } } : {}),
  };
}
