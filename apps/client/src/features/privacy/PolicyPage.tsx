import { Stack, useLocale, useT } from "@nextcupfree/ui";
import { useEffect } from "react";
import { useLocation } from "react-router";
import { privacyMessages } from "./messages.ts";
import { operator, operatorPlaceholder } from "./operator.ts";
import { PolicyEn } from "./PolicyEn.tsx";
import { PolicyRu } from "./PolicyRu.tsx";
import "./privacy.css";

export type OperatorDetails = Record<keyof typeof operator, string>;

/** `/privacy` — privacy policy in the interface language. */
export function PolicyPage({ details = operator }: { details?: OperatorDetails }) {
  const t = useT(privacyMessages);
  const { locale } = useLocale();
  const { hash } = useLocation();
  const shown = Object.fromEntries(
    Object.entries(details).map(([key, value]) => [key, value === operatorPlaceholder ? t("policy.placeholder") : value]),
  ) as OperatorDetails;
  const Policy = locale === "ru" ? PolicyRu : PolicyEn;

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
