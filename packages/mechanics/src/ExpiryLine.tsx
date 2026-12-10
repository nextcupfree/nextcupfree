import { useFormatters, useT } from "@nextcupfree/ui";
import { mechanicsMessages } from "./messages.ts";

/** «Сгорят 7 января»: when the balance of a counter expires; nothing when it does not. */
export function ExpiryLine({ expiresAt, className }: { expiresAt: string | undefined; className?: string }) {
  const t = useT(mechanicsMessages);
  const { formatDate } = useFormatters();
  if (!expiresAt) return null;
  return <p className={className ?? "ncf-expiry"}>{t("expiry.line", { date: formatDate(expiresAt, { day: "numeric", month: "long" }) })}</p>;
}
