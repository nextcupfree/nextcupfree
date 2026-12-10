import { SocialButtons, Stack, useT, type SocialProvider } from "@nextcupfree/ui";
import { useMeta } from "../../app/meta-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { socialMessages } from "./messages.ts";
import { useStartSocial, withoutEmail, type StartInput } from "./social.ts";

type Props = {
  /**
   * Checks the sign-up form for this provider (shows the field errors) and
   * returns the start input, or null when the form is not ready.
   */
  prepare: (provider: SocialProvider, emailRequired: boolean) => StartInput | null;
};

/** «Зарегистрироваться через …» under the sign-up form; uses its Business name and email. */
export function SocialSignUp({ prepare }: Props) {
  const t = useT(socialMessages);
  const providers = useMeta().meta?.socialProviders ?? [];
  const { busy, error, start } = useStartSocial();
  if (providers.length === 0) return null;
  const select = (provider: SocialProvider) => {
    const input = prepare(provider, withoutEmail.has(provider));
    if (input) start(provider, input);
  };
  return (
    <Stack gap={2}>
      <p className="ncf-muted">{t("social.signUpWith")}</p>
      <SocialButtons providers={providers} label={t("social.signUpWith")} busy={busy} onSelect={select} />
      {providers.some((provider) => withoutEmail.has(provider)) ? <p className="ncf-muted">{t("social.signUpHint")}</p> : null}
      {error ? <ErrorNotice error={error} /> : null}
    </Stack>
  );
}
