import { render, type RenderOptions } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { I18nProvider } from "./i18n/I18nProvider.tsx";
import type { Locale } from "./i18n/locale.ts";

/** Renders inside `I18nProvider`; test-only helper. */
export function renderWithI18n(ui: ReactElement, { locale = "en", onLocaleChange, ...options }: RenderOptions & { locale?: Locale; onLocaleChange?: (locale: Locale) => void } = {}) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    onLocaleChange ? (
      <I18nProvider locale={locale} onLocaleChange={onLocaleChange}>
        {children}
      </I18nProvider>
    ) : (
      <I18nProvider locale={locale}>{children}</I18nProvider>
    );
  return render(ui, { ...options, wrapper });
}
