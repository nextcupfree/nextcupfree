import { Stack, useLocale, useT, type Locale } from "@nextcupfree/ui";
import { useEffect, type ComponentType } from "react";
import { useLocation } from "react-router";
import { privacyMessages } from "./messages.ts";
import { operator, operatorPlaceholder } from "./operator.ts";
import { PolicyDe } from "./PolicyDe.tsx";
import { PolicyEn } from "./PolicyEn.tsx";
import { PolicyKk } from "./PolicyKk.tsx";
import { PolicyRu } from "./PolicyRu.tsx";
import { PolicyUz } from "./PolicyUz.tsx";
import "./privacy.css";

export type OperatorDetails = Record<keyof typeof operator, string>;

/** The policy text in each interface language; every translation names the Russian text as prevailing. */
const policies: Record<Locale, ComponentType<{ operator: OperatorDetails }>> = {
  ru: PolicyRu,
  en: PolicyEn,
  kk: PolicyKk,
  uz: PolicyUz,
  de: PolicyDe,
};

/** `/privacy` — privacy policy in the interface language. */
export function PolicyPage({ details = operator }: { details?: OperatorDetails }) {
  const t = useT(privacyMessages);
  const { locale } = useLocale();
  const { hash } = useLocation();
  const shown = Object.fromEntries(
    Object.entries(details).map(([key, value]) => [key, value === operatorPlaceholder ? t("policy.placeholder") : value]),
  ) as OperatorDetails;
  const Policy = policies[locale];

  // `/privacy#partners` from the partners block on a card.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView?.();
  }, [hash]);
  return (
    <article className="ncf-policy">
      <Stack gap={3}>
        <h1>{t("policy.title")}</h1>
        <Policy operator={shown} />
      </Stack>
    </article>
  );
}
