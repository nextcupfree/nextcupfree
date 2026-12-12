// A single number: the first measure of the only row, or a ratio as a percentage.
import { useFormatters, useT } from "@nextcupfree/ui";
import { reportsMessages } from "./messages.ts";

/** `format` overrides the plain number (e.g. kopecks shown in rubles). */
export function NumberTile({ value, format }: { value: number | null; format?: ((value: number) => string) | undefined }) {
  const { formatNumber } = useFormatters();
  return <p className="ncf-report__number">{value === null ? "—" : (format ?? formatNumber)(value)}</p>;
}

export type RatioTileProps = {
  value: number | null;
  numerator: number | null;
  denominator: number | null;
  /** What the ratio counts. */
  of?: "customers" | "feedback";
};

export function RatioTile({ value, numerator, denominator, of = "customers" }: RatioTileProps) {
  const t = useT(reportsMessages);
  const { formatNumber } = useFormatters();
  return (
    <>
      <p className="ncf-report__number">{value === null ? "—" : formatNumber(value, { style: "percent", maximumFractionDigits: 0 })}</p>
      <p className="ncf-muted">
        {value === null || numerator === null || denominator === null
          ? t(of === "feedback" ? "reports.ratioFeedbackEmpty" : "reports.ratioEmpty")
          : t(of === "feedback" ? "reports.ratioOfFeedback" : "reports.ratioOf", { numerator: formatNumber(numerator), denominator: formatNumber(denominator) })}
      </p>
    </>
  );
}
