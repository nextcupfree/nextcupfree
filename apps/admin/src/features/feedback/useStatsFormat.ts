import { useFormatters, type NumberOptions } from "@nextcupfree/ui";
import { useMemo } from "react";

/** Numbers of the statistics in the UI language; an unknown value is "—". */
export function useStatsFormat() {
  const { formatNumber } = useFormatters();
  return useMemo(() => {
    const oneDigit = { minimumFractionDigits: 1, maximumFractionDigits: 1 } as const;
    const of = (options: NumberOptions) => (value: number | null) => (value === null ? "—" : formatNumber(value, options));
    return {
      number: of({}),
      rating: of(oneDigit),
      percent: of({ style: "percent", maximumFractionDigits: 0 }),
      ratingChange: of({ ...oneDigit, signDisplay: "exceptZero" }),
      percentChange: of({ style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" }),
      pointsChange: of({ maximumFractionDigits: 0, signDisplay: "exceptZero" }),
    };
  }, [formatNumber]);
}
