import type { Client } from "@nextcupfree/sdk";
import { I18nProvider, ThemeScope, type Locale } from "@nextcupfree/ui";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { RouterProvider } from "react-router/dom";
import type { Session } from "../shared/types.ts";
import { initialLocale, persistLocale, setActiveLocale } from "./locale.ts";
import { MetaProvider } from "./meta-context.tsx";
import type { AppRouter } from "./router.tsx";
import { SdkProvider } from "./sdk-context.tsx";
import { SessionProvider } from "./session.tsx";
import { StaffLocale, type LocaleChoice } from "./StaffLocale.tsx";

export type AppProvidersProps = {
  client: Client;
  children: ReactNode;
  locale?: Locale;
  /** Tests start signed in (`Session`) or signed out (`null`); otherwise `GET /auth/session` decides. */
  session?: Session | null;
};

/** Theme, language, protocol client, server meta and the staff session. */
export function AppProviders({ client, children, locale: fixedLocale, session }: AppProvidersProps) {
  const [locale, setLocale] = useState<Locale>(() => fixedLocale ?? initialLocale());
  const [choice, setChoice] = useState<LocaleChoice | null>(null);
  const changeLocale = useCallback((next: Locale) => {
    setActiveLocale(next);
    setLocale(next);
    persistLocale(next);
    setChoice({ locale: next });
  }, []);
  const adoptLocale = useCallback((next: Locale) => {
    setActiveLocale(next);
    setLocale(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <ThemeScope>
      <I18nProvider locale={locale} onLocaleChange={changeLocale}>
        <SdkProvider client={client}>
          <MetaProvider>
            <SessionProvider {...(session !== undefined ? { initial: session } : {})}>
              <StaffLocale choice={choice} onAdopt={fixedLocale === undefined ? adoptLocale : undefined} />
              {children}
            </SessionProvider>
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
