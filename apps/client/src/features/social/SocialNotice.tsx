import { Notice, useLocale, useT } from "@nextcupfree/ui";
import { useLocation } from "react-router";
import { socialMessages } from "./messages.ts";
import { providerName, socialReturnOf } from "./social.ts";

/** The outcome of a provider sign-in, on the page the guest came back to. */
export function SocialNotice() {
  const t = useT(socialMessages);
  const { locale } = useLocale();
  const social = socialReturnOf(useLocation().state);
  if (!social) return null;
  return (
    <Notice tone="success">
      {social.outcome === "joined" ? t("social.restored") : t("social.linked", { provider: providerName(social.provider, locale) })}
    </Notice>
  );
}
