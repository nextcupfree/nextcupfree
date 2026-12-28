import type { Client } from "@nextcupfree/sdk";
import { I18nProvider, ThemeScope, type Locale } from "@nextcupfree/ui";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { RouterProvider } from "react-router/dom";
import { CardsProvider, type CardsState } from "../shared/cards-store.tsx";
import { GuestEvents } from "../shared/useGuestEvents.ts";
import { initialLocale, persistLocale } from "./locale.ts";
import { MetaProvider } from "./meta-context.tsx";
import type { AppRouter } from "./router.tsx";
import { SdkProvider } from "./sdk-context.tsx";

export type AppProvidersProps = {
  client: Client;
  children: ReactNode;
  /** Tests start with prepared cards. */
  initialCards?: CardsState;
  locale?: Locale;
  /** Keep the last known cards on this Device (default); the live demo keeps nothing. */
  offline?: boolean;
};

/** Theme, language, protocol client, server meta, cards and live events. */
export function AppProviders({ client, children, initialCards, locale: fixedLocale, offline = true }: AppProvidersProps) {
  const [locale, setLocale] = useState<Locale>(() => fixedLocale ?? initialLocale());
  const changeLocale = useCallback((next: Locale) => {
    setLocale(next);
    persistLocale(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <ThemeScope>
      <I18nProvider locale={locale} onLocaleChange={changeLocale}>
        <SdkProvider client={client}>
          <MetaProvider>
            <CardsProvider offline={offline} {...(initialCards ? { initial: initialCards } : {})}>
              <GuestEvents />
              {children}
            </CardsProvider>
          </MetaProvider>
        </SdkProvider>
      </I18nProvider>
    </ThemeScope>
  );
}

export function App({ client, router }: { client: Client; router: AppRouter }) {
  return (
    <AppProviders client={client}>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
