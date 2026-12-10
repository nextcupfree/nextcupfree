import { useT } from "@nextcupfree/ui";
import type { Operation } from "../../shared/types.ts";
import { accrualMessages } from "./messages.ts";
import "./accrual.css";

/**
 * "+1 бонус уровня", "+2 за друга": tier and referral bonuses the server wrote with an accrual
 * (`AccrualResult.bonuses`). Only this Customer's: the referrer's bonus of the same accrual is not shown.
 */
export function AccrualBonuses({ bonuses, customerId }: { bonuses: readonly Operation[] | undefined; customerId: string }) {
  const t = useT(accrualMessages);
  const own = (bonuses ?? []).filter((b) => b.customerId === customerId && b.amount > 0 && (b.kind === "tier" || b.kind === "referral"));
  if (own.length === 0) return null;
  return (
    <ul className="ncf-accrual-bonuses">
      {own.map((bonus) => (
        <li key={bonus.id}>{t(bonus.kind === "tier" ? "bonus.tier" : "bonus.referral", { amount: bonus.amount })}</li>
      ))}
    </ul>
  );
}
