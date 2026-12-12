// Report definitions of the Statistics page: one JSON file per report next to package.json.
import type { ReportDefinition } from "./types.ts";

export { textFor, type TextLocale } from "./localized.ts";
export type { LocalizedText, ReportDefinition, ReportView } from "./types.ts";

const files = import.meta.glob<ReportDefinition>(["../*.json", "!../package.json", "!../tsconfig.json"], { eager: true, import: "default" });

/** Every definition found, by id. */
export const allDefinitions: ReportDefinition[] = Object.values(files).sort((a, b) => a.id.localeCompare(b.id));

/** Order of the cards on the Statistics page. */
export const layout: readonly string[] = [
  "customers",
  "subscribers",
  "reminders-sent",
  "retention-7",
  "retention-30",
  "retention-90",
  "new-customers",
  "visits",
  "stamps",
  "points",
  "receipts",
  "average-receipt",
  "redemptions",
  "busiest-days",
  "visits-by-location",
  "guests-by-location",
  "stamps-by-cashier",
  "redemptions-by-cashier",
  "feedback-rating",
  "feedback-low-share",
  "feedback-by-rating",
  "feedback-rating-trend",
  "feedback-by-location",
  "feedback-by-cashier",
  "top-guests",
];

const byId = new Map(allDefinitions.map((d) => [d.id, d]));

/** The definitions in `layout` order (ids without a file are skipped). */
export const reportDefinitions: ReportDefinition[] = layout.flatMap((id) => byId.get(id) ?? []);
