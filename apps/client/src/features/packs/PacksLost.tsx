import { useT } from "@nextcupfree/ui";
import type { GuestCard } from "../../shared/types.ts";
import { packsMessages } from "./messages.ts";

/** What the guest has paid for and loses with their data; nothing without such packs. */
export function PacksLost({ cards }: { cards: readonly GuestCard[] }) {
  const t = useT(packsMessages);
  const lost = cards.flatMap(({ business, customer }) => (customer.packs ?? []).filter((p) => p.left > 0).map((pack) => ({ pack, business: business.name })));
  if (lost.length === 0) return null;
  return (
    <div>
      <strong>{t("lost.title")}</strong>
      <ul>
        {lost.map(({ pack, business }) => (
          <li key={pack.id}>{t("lost.item", { business, title: pack.title, left: pack.left })}</li>
        ))}
      </ul>
    </div>
  );
}
