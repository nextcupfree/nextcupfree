import { formatUnits, offerFit } from "@nextcupfree/mechanics";
import { formatNumber, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import type { GuestCard } from "../../shared/types.ts";
import { cardMessages } from "./messages.ts";

/** The longest delay `setTimeout` takes; a deadline is at most 31 days away. */
const maxDelay = 2 ** 31 - 1;

/**
 * Personal offers of the card, the one that ends first on top: the bonus and its last day. An offer goes
 * away when a purchase used it (the card comes without it) and at its deadline, even on an open page.
 */
export function OfferBlock({ card }: { card: GuestCard }) {
  const t = useT(cardMessages);
  const { locale } = useLocale();
  const { formatDate } = useFormatters();
  const [now, setNow] = useState(() => Date.now());
  const all = card.customer.offers ?? [];
  const offers = all.filter((o) => Date.parse(o.expiresAt) > now);
  const next = offers.length > 0 ? Math.min(...offers.map((o) => Date.parse(o.expiresAt))) : undefined;
  useEffect(() => {
    if (next === undefined) return;
    const update = () => setNow(Date.now());
    const timer = setTimeout(update, Math.min(maxDelay, Math.max(0, next - Date.now())));
    // Timers of a sleeping phone are late.
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [next, now]);
  if (offers.length === 0) return null;
  const fits = offers.flatMap((o) => {
    const program = card.programs.find((p) => p.id === o.programId);
    const fit = program && offerFit(program, card.customer.balances[o.programId]?.[o.counter] ?? 0, o);
    return fit ? [fit] : [];
  });
  const waits = fits.length > 0 && fits.every((fit) => fit.max === 0);
  return (
    <section className="ncf-offers" aria-label={t("offer.label")}>
      <ul>
        {offers.map((o) => {
          const program = card.programs.find((p) => p.id === o.programId);
          const units = program ? formatUnits(locale, program, o.amount) : formatNumber(o.amount, locale);
          // `expiresAt` is the midnight after the last day.
          return <li key={o.id}>{t("offer.bonus", { units, date: formatDate(Date.parse(o.expiresAt) - 1, "dayMonth") })}</li>;
        })}
      </ul>
      <p className="ncf-muted">
        {t(waits ? "offer.waits" : "offer.next")}
        {offers.length > 1 ? ` ${t("offer.onePerPurchase")}` : null}
      </p>
      {!waits && fits.some((fit) => !fit.sure) ? <p className="ncf-muted">{t("offer.partial")}</p> : null}
    </section>
  );
}
