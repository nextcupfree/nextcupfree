import { Notice, useT } from "@nextcupfree/ui";
import type { GuestCard } from "../../shared/types.ts";
import { birthdayProgramOf, birthdayStatusKey } from "./birthday.ts";
import { cardMessages } from "./messages.ts";

/**
 * «День рождения» on the card: only on the gift days, what the guest gets (with the Owner's text) or why
 * not this year. The date itself is entered and shown in «Мои данные» (`GuestDetails`).
 */
export function BirthdayBlock({ card }: { card: GuestCard }) {
  const t = useT(cardMessages);
  const program = birthdayProgramOf(card);
  const status = program && card.customer.birthdayBonus?.[program.id];
  if (!program || !status) return null;
  const { discountPercent, text } = program.birthday;
  return (
    <section aria-label={t("birthday.label")}>
      <Notice tone={status === "early" ? "info" : "success"}>
        <p className="ncf-birthday__status">{t(birthdayStatusKey(program.birthday, status), { percent: discountPercent ?? 0 })}</p>
        {status === "available" && text ? <p className="ncf-birthday__owner">{text}</p> : null}
      </Notice>
    </section>
  );
}
