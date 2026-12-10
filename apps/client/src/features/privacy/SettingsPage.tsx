import { Button, LanguageSwitcher, Notice, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router";
import { useCards, useCardsActions } from "../../shared/cards-store.tsx";
import { hiddenPartnerBlocks, showAllPartners } from "../card/partners.ts";
import { ConsentSwitch } from "../push/index.ts";
import { RecoverySection } from "../recovery/index.ts";
import { DeleteData } from "./DeleteData.tsx";
import { privacyMessages } from "./messages.ts";

/** `/settings` — language, card recovery, consents, hidden partner offers, privacy policy and data deletion. */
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
      <HiddenPartners />
      <Link to="/privacy">{t("settings.privacy")}</Link>
      <DeleteData />
    </Stack>
  );
}

/** «Показать предложения партнёров»: shown only while the guest has hidden the partners block of some business. */
function HiddenPartners() {
  const t = useT(privacyMessages);
  const [hidden] = useState(() => hiddenPartnerBlocks().length > 0);
  const [shown, setShown] = useState(false);
  if (!hidden) return null;
  return (
    <section>
      <Stack gap={2} align="start">
        <h2>{t("settings.partners")}</h2>
        {shown ? (
          <Notice tone="success">{t("settings.partnersShown")}</Notice>
        ) : (
          <Button
            variant="secondary"
            onClick={() => {
              showAllPartners();
              setShown(true);
            }}
          >
            {t("settings.partnersShow")}
          </Button>
        )}
      </Stack>
    </section>
  );
}
