import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import type { Locale } from "./locale.ts";
import { translate, type MessageBundle, type MessageParams, type Messages } from "./messages.ts";

type I18nContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export type I18nProviderProps = {
  locale: Locale;
  /** Called when the user picks another language; the app stores the choice and passes the new `locale`. */
  onLocaleChange?: (locale: Locale) => void;
  children?: ReactNode;
};

/** Provides the UI language. Controlled: the app owns and persists `locale`. */
export function I18nProvider({ locale, onLocaleChange, children }: I18nProviderProps) {
  const setLocale = useCallback(
    (next: Locale) => {
      if (next !== locale) onLocaleChange?.(next);
    },
    [locale, onLocaleChange],
  );
  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return <I18nContext value={value}>{children}</I18nContext>;
}

function useI18nContext(hook: string): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error(`${hook}() must be used inside <I18nProvider>`);
  return context;
}

/** Current UI language and a setter that asks the app to switch it. */
export function useLocale(): I18nContextValue {
  return useI18nContext("useLocale");
}

export type Translate<M extends Messages> = (key: keyof M & string, params?: MessageParams) => string;

/** Translation function for one message bundle in the current language. */
export function useT<M extends Messages>(bundle: MessageBundle<M>): Translate<M> {
  const { locale } = useI18nContext("useT");
  return useCallback((key, params) => translate(bundle, locale, key, params), [bundle, locale]);
}

export type Formatters = {
  formatNumber: (value: number) => string;
  formatDate: (value: Date | string | number, options?: Intl.DateTimeFormatOptions) => string;
};

/** Number and date formatting for the current language. */
export function useFormatters(): Formatters {
  const { locale } = useI18nContext("useFormatters");
  return useMemo(() => {
    const number = new Intl.NumberFormat(locale);
    const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    return {
      formatNumber: (value) => number.format(value),
      formatDate: (value, options) => {
        const instant = value instanceof Date ? value : new Date(value);
        return options ? new Intl.DateTimeFormat(locale, options).format(instant) : date.format(instant);
      },
    };
  }, [locale]);
}
