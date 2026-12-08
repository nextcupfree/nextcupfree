// A report definition: packages/protocol/schemas/report-definition.schema.json.
import type { Query } from "@nextcupfree/sdk";

export type LocalizedText = { ru: string; en: string };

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
};
