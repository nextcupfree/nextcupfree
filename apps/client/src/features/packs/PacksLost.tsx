import { useT } from "@nextcupfree/ui";
import { packsMessages } from "./messages.ts";
import type { ShownPack } from "./PackList.tsx";

/** A loaded card or one saved on this Device. */
type CardWithPacks = { business: { name: string }; customer: { packs?: readonly ShownPack[] } };

/** What the guest has paid for and loses with their data; nothing without such packs. `unknown`: the server has not confirmed the cards. */
export function PacksLost({ cards, unknown }: { cards: readonly CardWithPacks[]; unknown: boolean }) {
  const t = useT(packsMessages);
  const lost = cards.flatMap(({ business, customer }) => (customer.packs ?? []).filter((p) => p.left > 0).map((pack) => ({ pack, business: business.name })));
  return (
    <>
      {lost.length > 0 ? (
        <div>
          <strong>{t("lost.title")}</strong>
          <ul>
            {lost.map(({ pack, business }) => (
              <li key={pack.id}>{t("lost.item", { business, title: pack.title, left: pack.left })}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {unknown ? <span>{t("lost.unknown")}</span> : null}
    </>
  );
}
