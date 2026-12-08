// Runs a report definition: injects the time zone, divides ratios, folds days into weekdays, locks paid reports.
import type { ReportDefinition } from "@nextcupfree/reports";
import type { Client } from "@nextcupfree/sdk";
import type { Query, QueryResult } from "../../shared/types.ts";

export type ReportColumn = { name: string; type: QueryResult["columns"][number]["type"] | "weekday" };
/** Rows of a report; a `weekday` column holds 1 (Monday) … 7 (Sunday). */
export type ReportData = { columns: ReportColumn[]; rows: unknown[][]; truncated: boolean };

export type ReportOutcome =
  | { state: "locked" }
  | { state: "ready"; data: ReportData }
  | { state: "ratio"; value: number | null; numerator: number | null; denominator: number | null };

export type RunOptions = { timeZone: string; features: readonly string[] };

export async function runReport(sdk: Client, def: ReportDefinition, { timeZone, features }: RunOptions): Promise<ReportOutcome> {
  if (def.requiresFeature && !features.includes(def.requiresFeature)) return { state: "locked" };
  const run = (q: Query) => sdk.reports.query({ ...q, timeZone });
  if (def.view.type === "ratio") {
    if (!def.denominator) throw new Error(`report ${def.id}: ratio without a denominator`);
    const [top, bottom] = await Promise.all([run(def.query), run(def.denominator)]);
    const numerator = firstMeasure(def.query, top);
    const denominator = firstMeasure(def.denominator, bottom);
    const value = numerator === null || denominator === null || denominator === 0 ? null : numerator / denominator;
    return { state: "ratio", value, numerator, denominator };
  }
  const result = await run(def.query);
  const data: ReportData = { columns: result.columns, rows: result.rows, truncated: result.truncated };
  return { state: "ready", data: def.view.fold === "weekday" ? foldWeekdays(data, def.view.x, timeZone) : data };
}

/** The first measure of the first row (it follows the dimensions). */
function firstMeasure(q: Query, result: QueryResult): number | null {
  const value = result.rows[0]?.[q.dimensions?.length ?? 0];
  return typeof value === "number" ? value : null;
}

const weekdays: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/** Sums the measures of day buckets per day of the week, Monday … Sunday, zeros included. */
function foldWeekdays(data: ReportData, x: string | undefined, timeZone: string): ReportData {
  const at = data.columns.findIndex((c) => c.name === x && c.type === "time");
  if (at < 0) return data;
  const format = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" });
  const measures = data.columns.flatMap((c, i) => (i !== at && c.type === "number" ? [i] : []));
  const sums = Array.from({ length: 7 }, () => measures.map(() => 0));
  for (const row of data.rows) {
    const day = weekdays[format.format(new Date(String(row[at])))];
    if (day === undefined) continue;
    measures.forEach((m, k) => {
      const v = row[m];
      if (typeof v === "number") sums[day - 1]![k]! += v;
    });
  }
  return {
    columns: [{ name: data.columns[at]!.name, type: "weekday" }, ...measures.map((m) => data.columns[m]!)],
    rows: sums.map((values, i) => [i + 1, ...values]),
    truncated: data.truncated,
  };
}
