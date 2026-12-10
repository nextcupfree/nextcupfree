// Finds the Reward a Redemption is for, to show its title, and words a Redemption for the guest.
import { formatRubles, formatUnits } from "@nextcupfree/mechanics";
import type { Locale, Translate } from "@nextcupfree/ui";
import type { GuestCard, Redemption } from "../../shared/types.ts";
import type { redemptionMessages } from "./messages.ts";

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

/** What the guest confirms and what was confirmed: a reward with its cost in the mechanic's units, or a points discount on a bill. */
export function redemptionTexts(
  t: Translate<typeof redemptionMessages.ru>,
  locale: Locale,
  cards: readonly GuestCard[],
  redemption: Redemption,
): { pending: string; confirmed: string } {
  if (redemption.kind === "discount") {
    const params = { discount: redemption.cost, receipt: formatRubles(redemption.receiptAmount ?? 0, locale) };
    return { pending: t("redemption.pendingDiscount", params), confirmed: t("redemption.confirmedDiscount", params) };
  }
  const reward = rewardTitle(cards, redemption) ?? t("redemption.rewardFallback");
  const program = cards.flatMap((card) => card.programs).find((p) => p.id === redemption.programId);
  const units = formatUnits(locale, program ?? { mechanic: "" }, redemption.cost);
  return { pending: t("redemption.pending", { units, reward }), confirmed: t("redemption.confirmed", { reward }) };
}
