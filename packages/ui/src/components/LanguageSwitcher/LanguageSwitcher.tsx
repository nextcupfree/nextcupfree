import { coreMessages } from "../../i18n/core-messages.ts";
import { useLocale, useT } from "../../i18n/I18nProvider.tsx";
import { locales, type Locale } from "../../i18n/locale.ts";
import "./LanguageSwitcher.css";

function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

/**
 * A native select of the UI languages, each named in its own language;
 * asks the app to switch through `I18nProvider`'s `onLocaleChange`.
 */
export function LanguageSwitcher() {
  const { locale, setLocale } = useLocale();
  const t = useT(coreMessages);
  return (
    <select
      className="ncf-language-switcher"
      aria-label={t("language.label")}
      value={locale}
      onChange={(event) => {
        if (isLocale(event.target.value)) setLocale(event.target.value);
      }}
    >
      {locales.map((option) => (
        <option key={option} value={option} lang={option}>
          {t(`language.${option}`)}
        </option>
      ))}
    </select>
  );
}
