import { useT } from "@nextcupfree/ui";
import { cardMessages } from "./messages.ts";
import type { Promo } from "./promo.ts";

/** The business's promo text under the card header; a link when the business gave one. */
export function PromoBanner({ promo }: { promo: Promo }) {
  const t = useT(cardMessages);
  return (
    <aside className="ncf-promo" aria-label={t("promo.label")}>
      {promo.url ? (
        <a href={promo.url} target="_blank" rel="noopener noreferrer">
          {promo.text}
        </a>
      ) : (
        <p>{promo.text}</p>
      )}
    </aside>
  );
}
