// Finds the Reward a Redemption is for, to show its title.
import type { GuestCard, Redemption } from "../../shared/types.ts";

export function rewardTitle(cards: readonly GuestCard[], redemption: Pick<Redemption, "programId" | "rewardId">): string | undefined {
  for (const card of cards) {
    const program = card.programs.find((p) => p.id === redemption.programId);
    const reward = program?.rewards.find((r) => r.id === redemption.rewardId);
    const title = reward?.attrs?.public?.["title"];
    if (typeof title === "string") return title;
  }
  return undefined;
}

export function cardOfCustomer(cards: readonly GuestCard[], customerId: string): GuestCard | undefined {
  return cards.find((card) => card.customer.id === customerId);
}

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
