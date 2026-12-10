import { SocialButtons, Stack, useT } from "@nextcupfree/ui";
import { useMeta } from "../../app/meta-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { socialMessages } from "./messages.ts";
import { useStartSocial } from "./social.ts";

/** «Войти через …» on the sign-in page; nothing while the server enables no provider. */
export function SocialSignIn() {
  const t = useT(socialMessages);
  const providers = useMeta().meta?.socialProviders ?? [];
  const { busy, error, start } = useStartSocial();
  if (providers.length === 0) return null;
  return (
    <Stack gap={2}>
      <p className="ncf-muted">{t("social.signInWith")}</p>
      <SocialButtons providers={providers} label={t("social.signInWith")} busy={busy} onSelect={(provider) => start(provider, { intent: "signIn" })} />
      {error ? <ErrorNotice error={error} /> : null}
    </Stack>
  );
}
