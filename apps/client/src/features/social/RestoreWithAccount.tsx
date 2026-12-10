import { SocialButtons, Stack, useT } from "@nextcupfree/ui";
import { useMeta } from "../../app/meta-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { socialMessages } from "./messages.ts";
import { useStartSocial } from "./social.ts";

/** «Восстановить карты через …»: buttons of the enabled providers; nothing when none is enabled. */
export function RestoreWithAccount({ returnTo = "/" }: { returnTo?: string }) {
  const t = useT(socialMessages);
  const providers = useMeta().meta?.socialProviders ?? [];
  const { busy, error, start } = useStartSocial(returnTo);
  if (providers.length === 0) return null;
  return (
    <Stack gap={2} align="stretch">
      <p className="ncf-muted">{t("social.restoreWith")}</p>
      <SocialButtons providers={providers} label={t("social.restoreWith")} busy={busy} onSelect={start} />
      {error ? <ErrorNotice error={error} /> : null}
    </Stack>
  );
}
