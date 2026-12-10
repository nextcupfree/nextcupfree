import type { Schemas } from "@nextcupfree/sdk";
import { Button, Card, Notice, SocialButtons, Stack, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router";
import { useMeta } from "../../app/meta-context.tsx";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { socialMessages } from "./messages.ts";
import { linkedProviderOf, providerName, useStartSocial } from "./social.ts";

type Identity = Schemas["SocialIdentity"];

/** «Аккаунт»: linked accounts of this Staff member, unlink, link another. */
export function LinkedAccounts() {
  const t = useT(socialMessages);
  const sdk = useSdk();
  const providers = useMeta().meta?.socialProviders ?? [];
  const justLinked = linkedProviderOf(useLocation().state);
  const { locale } = useLocale();
  const [identities, setIdentities] = useState<Identity[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const { busy, error: startError, start } = useStartSocial();
  const enabled = providers.length > 0;

  const reload = useCallback(async () => {
    try {
      setIdentities((await sdk.auth.social.list()).identities);
      setError(null);
    } catch (cause) {
      setError(cause);
    }
  }, [sdk]);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  if (!enabled) return null;
  const linked = new Set((identities ?? []).map((identity) => identity.provider));
  const more = providers.filter((provider) => !linked.has(provider));
  return (
    <Card>
      <Stack gap={3}>
        <h2>{t("social.title")}</h2>
        <p className="ncf-muted">{t("social.text")}</p>
        {justLinked && !linked.has(justLinked) ? <Notice tone="success">{t("social.linked", { provider: providerName(justLinked, locale) })}</Notice> : null}
        {error ? <ErrorNotice error={error} onRetry={() => void reload()} /> : null}
        {(identities ?? []).map((identity) => (
          <Linked key={identity.provider} provider={identity.provider} onChange={() => void reload()} />
        ))}
        {identities && more.length > 0 ? (
          <SocialButtons providers={more} label={t("social.link")} busy={busy} onSelect={(provider) => start(provider, { intent: "link" })} />
        ) : null}
        {startError ? <ErrorNotice error={startError} /> : null}
      </Stack>
    </Card>
  );
}

function Linked({ provider, onChange }: { provider: string; onChange: () => void }) {
  const t = useT(socialMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const unlink = async () => {
    setBusy(true);
    setError(null);
    try {
      await sdk.auth.social.unlink(provider);
      onChange();
    } catch (cause) {
      setError(cause);
      setBusy(false);
    }
  };
  return (
    <Stack gap={2}>
      <Stack direction="row" gap={2} align="center" justify="between">
        <span>{t("social.linked", { provider: providerName(provider, locale) })}</span>
        <Button variant="ghost" loading={busy} onClick={() => void unlink()}>
          {t("social.unlink")}
        </Button>
      </Stack>
      {error ? <ErrorNotice error={error} /> : null}
    </Stack>
  );
}
