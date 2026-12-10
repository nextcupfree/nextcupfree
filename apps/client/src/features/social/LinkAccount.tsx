import type { Schemas } from "@nextcupfree/sdk";
import { Card, Notice, SocialButtons, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useMeta } from "../../app/meta-context.tsx";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { socialMessages } from "./messages.ts";
import { providerName, useStartSocial } from "./social.ts";
import "./social.css";

type Identity = Schemas["SocialIdentity"];

/** Linked accounts of this guest; null until known (or when recovery is unavailable). */
function useLinkedAccounts(enabled: boolean): Identity[] | null {
  const sdk = useSdk();
  const [linked, setLinked] = useState<Identity[] | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    sdk.guest.recovery.get().then(
      (recovery) => {
        if (active) setLinked(recovery.social);
      },
      // Offline or no guest yet: offer the buttons anyway.
      () => {
        if (active) setLinked([]);
      },
    );
    return () => {
      active = false;
    };
  }, [sdk, enabled]);
  return linked;
}

/** «Привязать кабинет» at the bottom of a card: one press links the account or recovers the cards linked to it. */
export function LinkAccount({ returnTo }: { returnTo: string }) {
  const t = useT(socialMessages);
  const { locale } = useLocale();
  const providers = useMeta().meta?.socialProviders ?? [];
  const linked = useLinkedAccounts(providers.length > 0);
  const { busy, error, start } = useStartSocial(returnTo);
  if (providers.length === 0 || linked === null) return null;
  return (
    <Card className="ncf-social-link">
      <Stack gap={3}>
        <h2 className="ncf-social-link__title">{t("social.title")}</h2>
        {linked.length > 0 ? (
          <>
            {linked.map((identity) => (
              <Notice key={identity.provider} tone="success">
                {t("social.linked", { provider: providerName(identity.provider, locale) })}
              </Notice>
            ))}
            <Link to="/settings#recovery">{t("social.manage")}</Link>
          </>
        ) : (
          <>
            <p className="ncf-muted">{t("social.why")}</p>
            <SocialButtons providers={providers} label={t("social.title")} busy={busy} onSelect={start} />
            {error ? <ErrorNotice error={error} /> : null}
          </>
        )}
      </Stack>
    </Card>
  );
}
