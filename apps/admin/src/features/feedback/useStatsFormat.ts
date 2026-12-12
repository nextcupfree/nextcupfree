import { useLocale } from "@nextcupfree/ui";
import { useMemo } from "react";

/** Numbers of the statistics in the UI language; an unknown value is "—". */
export function useStatsFormat() {
  const { locale } = useLocale();
  return useMemo(() => {
    const oneDigit = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;
    const of = (options: Intl.NumberFormatOptions) => {
      const format = new Intl.NumberFormat(locale, options);
      return (value: number | null) => (value === null ? "—" : format.format(value));
    };
    return {
      number: of({}),
      rating: of(oneDigit),
      percent: of({ style: "percent", maximumFractionDigits: 0 }),
      ratingChange: of({ ...oneDigit, signDisplay: "exceptZero" }),
      percentChange: of({ style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" }),
      pointsChange: of({ maximumFractionDigits: 0, signDisplay: "exceptZero" }),
    };
  }, [locale]);
}
