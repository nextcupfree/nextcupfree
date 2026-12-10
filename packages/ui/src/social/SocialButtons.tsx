import { Button } from "../components/Button/Button.tsx";
import { useLocale, useT } from "../i18n/I18nProvider.tsx";
import { SocialMark } from "./marks.tsx";
import { socialMessages } from "./messages.ts";
import { orderProviders, type SocialProvider } from "./order.ts";
import "./social.css";

export type SocialButtonsProps = {
  /** `/meta.socialProviders`; unknown ids are dropped. */
  providers: readonly string[] | undefined;
  /** Accessible name of the group, e.g. «Войти через». */
  label: string;
  onSelect: (provider: SocialProvider) => void;
  /** The provider being started: its button spins, every button is disabled. */
  busy?: SocialProvider | null;
};

/** One button per enabled provider, ordered for the interface language. Renders nothing without providers. */
export function SocialButtons({ providers, label, onSelect, busy = null }: SocialButtonsProps) {
  const { locale } = useLocale();
  const t = useT(socialMessages);
  const shown = orderProviders(providers, locale);
  if (shown.length === 0) return null;
  return (
    <div className="ncf-social" role="group" aria-label={label}>
      {shown.map((provider) => (
        <Button
          key={provider}
          variant="secondary"
          fullWidth
          className="ncf-social__button"
          loading={busy === provider}
          disabled={busy !== null}
          onClick={() => onSelect(provider)}
        >
          <SocialMark provider={provider} />
          <span className="ncf-social__name">{t(`provider.${provider}`)}</span>
        </Button>
      ))}
    </div>
  );
}
