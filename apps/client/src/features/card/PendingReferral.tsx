import { formatUnits } from "@nextcupfree/mechanics";
import { useLocale, useT } from "@nextcupfree/ui";
import type { GuestCard } from "../../shared/types.ts";
import { cardMessages } from "./messages.ts";
import { referralProgramOf } from "./referral.ts";

/** «После первой покупки: +1 отметка от друга» while the card came from a Referral link and waits for its first accrual. */
export function PendingReferral({ card }: { card: GuestCard }) {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  const program = referralProgramOf(card);
  if (card.referral?.status !== "pending" || !program || program.referral.friendBonus <= 0) return null;
  return <p className="ncf-pending-referral">{t("referral.pending", { bonus: formatUnits(locale, program, program.referral.friendBonus) })}</p>;
}
