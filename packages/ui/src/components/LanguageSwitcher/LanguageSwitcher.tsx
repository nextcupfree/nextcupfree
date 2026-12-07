import { coreMessages } from "../../i18n/core-messages.ts";
import { useLocale, useT } from "../../i18n/I18nProvider.tsx";
import { locales } from "../../i18n/locale.ts";
import "./LanguageSwitcher.css";

/** RU / EN toggle; asks the app to switch through `I18nProvider`'s `onLocaleChange`. */
export function LanguageSwitcher() {
  const { locale, setLocale } = useLocale();
  const t = useT(coreMessages);
  return (
    <div className="ncf-language-switcher" role="radiogroup" aria-label={t("language.label")}>
      {locales.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          lang={option}
          aria-checked={option === locale}
          className="ncf-language-switcher__option"
          onClick={() => setLocale(option)}
        >
          {t(`language.${option}`)}
        </button>
      ))}
    </div>
  );
}
