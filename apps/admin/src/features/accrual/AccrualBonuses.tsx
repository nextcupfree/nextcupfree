import { useT } from "@nextcupfree/ui";
import type { Operation } from "../../shared/types.ts";
import { accrualMessages } from "./messages.ts";
import "./accrual.css";

const labels = {
  tier: "bonus.tier",
  happyHour: "bonus.happyHour",
  birthday: "bonus.birthday",
  referral: "bonus.referral",
  survey: "bonus.survey",
  partner: "bonus.partner",
  offer: "bonus.offer",
} as const;

/**
 * "+1 бонус уровня", "+1 счастливые часы", "+3 подарок ко дню рождения", "+2 за друга", "+1 за опрос",
 * "+1 от партнёра", "+1 персональный бонус": server bonuses written with an accrual
 * (`AccrualResult.bonuses`). Only this Customer's: the referrer's bonus of the same accrual is not shown.
 */
export function AccrualBonuses({ bonuses, customerId }: { bonuses: readonly Operation[] | undefined; customerId: string }) {
  const t = useT(accrualMessages);
  const own = (bonuses ?? []).filter((b) => b.customerId === customerId && b.amount > 0 && b.kind in labels);
  if (own.length === 0) return null;
  return (
    <ul className="ncf-accrual-bonuses">
      {own.map((bonus) => (
        <li key={bonus.id}>{t(labels[bonus.kind as keyof typeof labels], { amount: bonus.amount })}</li>
      ))}
    </ul>
  );
}
