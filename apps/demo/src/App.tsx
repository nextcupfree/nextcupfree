import { detectLocale, I18nProvider, LanguageSwitcher, type Locale, Stack, ThemeScope, useT } from "@nextcupfree/ui";
import { useEffect, useState } from "react";
import { Calculator } from "./calculator/Calculator.tsx";
import { DemoSection } from "./demo/DemoSection.tsx";
import { demoMessages } from "./demo/messages.ts";
import "./app.css";

function Page() {
  const t = useT(demoMessages);
  return (
    <div className="ncf-page">
      <header className="ncf-page__header">
        <strong>nextcupfree</strong>
        <LanguageSwitcher />
      </header>
      <main>
        <Stack gap={5}>
          <div>
            <h1>{t("page.title")}</h1>
            <p>{t("page.intro")}</p>
            <p className="ncf-page__muted">{t("page.private")}</p>
          </div>
          <DemoSection />
          <Calculator />
        </Stack>
      </main>
    </div>
  );
}

/** The language lasts for this page only: the demo stores nothing. */
export function App({ locale: initial = detectLocale(navigator.languages) }: { locale?: Locale }) {
  const [locale, setLocale] = useState<Locale>(initial);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <ThemeScope>
      <I18nProvider locale={locale} onLocaleChange={setLocale}>
        <Page />
      </I18nProvider>
    </ThemeScope>
  );
}
