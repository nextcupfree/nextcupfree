// A report definition: packages/protocol/schemas/report-definition.schema.json.
import type { Query } from "@nextcupfree/sdk";

/**
 * A text in the UI languages (docs/protocol.md «Языки»): `ru` and `en` are required,
 * `kk`, `uz` and `de` are optional; `textFor` falls back to `en`.
 */
export type LocalizedText = { ru: string; en: string; kk?: string; uz?: string; de?: string };

export type ReportView = {
  /** `ratio`: the first measure of `query` divided by the first measure of `denominator`. */
  type: "line" | "bar" | "table" | "number" | "ratio";
  /** Column on the horizontal axis (a dimension). */
  x?: string;
  /** Column of the values (a measure). */
  y?: string;
  series?: string;
  /** Fold the day buckets of `x` into days of the week, Monday first. */
  fold?: "weekday";
  /** `money`: the values are kopecks, shown in rubles. `rating`: average ratings with one decimal, a line on the axis 1–5. */
  format?: "money" | "rating";
};

export type ReportDefinition = {
  id: string;
  title: LocalizedText;
  description?: LocalizedText;
  /** Run with the `timeZone` the app picks; definitions never set it. */
  query: Query;
  denominator?: Query;
  view: ReportView;
  /** Plan feature; without it the report is shown locked and not run. */
  requiresFeature?: string;
  /** Shown only while an active Program uses this mechanic (`program.mechanic`). */
  mechanic?: string;
};
