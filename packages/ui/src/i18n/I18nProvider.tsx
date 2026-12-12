import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import {
  formatDate,
  formatMonth,
  formatMonthDay,
  formatMonthDayRange,
  formatNumber,
  formatRelativeMinutes,
  formatWeekday,
  type DateStyle,
  type MonthDay,
  type NumberOptions,
} from "./format.ts";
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

/** The functions of `format.ts` in the current language. */
export type Formatters = {
  formatNumber: (value: number, options?: NumberOptions) => string;
  /** The date with the time unless `style` says otherwise; in the device's time zone unless `timeZone` is given. */
  formatDate: (value: Date | string | number, style?: DateStyle, timeZone?: string) => string;
  /** 1 is Monday, 7 is Sunday. */
  formatWeekday: (isoWeekday: number) => string;
  /** Negative minutes are in the past. */
  formatRelativeMinutes: (minutes: number) => string;
  formatMonth: (month: number) => string;
  formatMonthDay: (date: MonthDay) => string;
  formatMonthDayRange: (range: { start: MonthDay; end: MonthDay }) => string;
};

/** Number and date formatting for the current language. */
export function useFormatters(): Formatters {
  const { locale } = useI18nContext("useFormatters");
  return useMemo(
    () => ({
      formatNumber: (value, options) => formatNumber(value, locale, options),
      formatDate: (value, style, timeZone) => formatDate(value, locale, style, timeZone),
      formatWeekday: (isoWeekday) => formatWeekday(isoWeekday, locale),
      formatRelativeMinutes: (minutes) => formatRelativeMinutes(minutes, locale),
      formatMonth: (month) => formatMonth(month, locale),
      formatMonthDay: (date) => formatMonthDay(date, locale),
      formatMonthDayRange: (range) => formatMonthDayRange(range, locale),
    }),
    [locale],
  );
}
