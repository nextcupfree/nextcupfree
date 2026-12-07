import { LanguageSwitcher, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useMemo } from "react";
import { Link, useLocation } from "react-router";
import { useCards, useCardsActions } from "../../shared/cards-store.tsx";
import { ConsentSwitch } from "../push/index.ts";
import { RecoverySection } from "../recovery/index.ts";
import { DeleteData } from "./DeleteData.tsx";
import { privacyMessages } from "./messages.ts";

/** `/settings` — language, card recovery, consents, privacy policy and data deletion. */
export function SettingsPage() {
  const t = useT(privacyMessages);
  const { cards } = useCards();
  const { refresh } = useCardsActions();
  const { hash } = useLocation();
  const subscribed = useMemo(() => Object.values(cards).filter((card) => card.marketingConsent), [cards]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // `/settings#recovery` from the "Save my cards" nudge.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView?.();
  }, [hash]);

  return (
    <Stack gap={5}>
      <h1>{t("settings.title")}</h1>
      <section>
        <Stack gap={2} align="start">
          <h2>{t("settings.language")}</h2>
          <LanguageSwitcher />
        </Stack>
      </section>
      <RecoverySection />
      <section>
        <Stack gap={3}>
          <h2>{t("settings.consents")}</h2>
          {subscribed.length === 0 ? <p className="ncf-muted">{t("settings.noConsents")}</p> : subscribed.map((card) => <ConsentSwitch key={card.business.id} card={card} />)}
        </Stack>
      </section>
      <Link to="/privacy">{t("settings.privacy")}</Link>
      <DeleteData />
    </Stack>
  );
}
