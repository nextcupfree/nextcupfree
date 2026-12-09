import { useT } from "@nextcupfree/ui";
import { cardMessages } from "./messages.ts";

/** «Работает на nextcupfree» under a card whose plan has no branding (plain text, not a link). */
export function ServiceMark() {
  const t = useT(cardMessages);
  return <p className="ncf-service-mark">{t("card.serviceMark")}</p>;
}
