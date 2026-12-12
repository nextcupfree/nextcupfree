// One report of the Statistics page: runs its definition on its own and shows a number, a ratio, a chart or top guests.
import { textFor, type ReportDefinition } from "@nextcupfree/reports";
import { formatRubles } from "@nextcupfree/mechanics";
import { Card, Spinner, useFormatters, useLocale, useT, type Translate } from "@nextcupfree/ui";
import { useCallback, useId, type ReactNode } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { useLoad } from "../../shared/useLoad.ts";
import { BarChart } from "./charts/BarChart.tsx";
import { DataTable } from "./charts/DataTable.tsx";
import { LineChart } from "./charts/LineChart.tsx";
import { reportsMessages } from "./messages.ts";
import { categoryLabel, nameKindOf, type Names } from "./names.ts";
import { NumberTile, RatioTile } from "./NumberTile.tsx";
import { runReport, type ReportColumn, type ReportData } from "./run-report.ts";
import { TopGuests } from "./TopGuests.tsx";

export type ReportCardProps = {
  definition: ReportDefinition;
  timeZone: string;
  features: readonly string[];
  /** Names of Location, Register, Staff and Program ids on the x axis. */
  names?: Names;
  /** Heading level of the title: 3 inside a section of the page. */
  level?: 2 | 3;
  /** Buttons and links under the report (Saved reports). */
  actions?: ReactNode;
};

const noNames: Names = {};
const ratingAxis = [1, 5] as const;

export function ReportCard({ definition, timeZone, features, names = noNames, level = 2, actions }: ReportCardProps) {
  const t = useT(reportsMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const headingId = useId();
  const load = useCallback(() => runReport(sdk, definition, { timeZone, features }), [sdk, definition, timeZone, features]);
  const { state, reload } = useLoad(load, `report ${definition.id}`);
  const Heading = level === 3 ? "h3" : "h2";

  let body;
  if (state.status === "loading") body = <Spinner />;
  else if (state.status === "error") body = <ErrorNotice error={state.error} onRetry={reload} />;
  else if (state.data.state === "locked") body = <p className="ncf-muted">🔒 {t("reports.locked")}</p>;
  else if (state.data.state === "ratio") body = <RatioTile {...state.data} of={definition.query.dataset === "feedback" ? "feedback" : "customers"} />;
  else body = <ReportBody definition={definition} data={state.data.data} timeZone={timeZone} names={names} />;

  return (
    <Card>
      <section className="ncf-report" aria-labelledby={headingId}>
        <Heading id={headingId}>{textFor(definition.title, locale)}</Heading>
        {definition.description ? <p className="ncf-muted ncf-report__description">{textFor(definition.description, locale)}</p> : null}
        {body}
        {actions}
      </section>
    </Card>
  );
}

type ReportBodyProps = { definition: ReportDefinition; data: ReportData; timeZone: string; names: Names };

const headerOfKind = { location: "reports.location", register: "reports.register", staff: "reports.cashier", program: "reports.program" } as const;

/** The chart or table of a report result (also the builder preview). */
export function ReportBody({ definition, data, timeZone, names }: ReportBodyProps) {
  const t = useT(reportsMessages);
  const { locale } = useLocale();
  const { formatNumber, formatDate } = useFormatters();
  const { view } = definition;
  // `money` values are kopecks; avg can be fractional, so round to whole kopecks first.
  const formats = {
    money: (v: number) => formatRubles(Math.round(v), locale),
    rating: (v: number) => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v),
  };
  const format = view.format ? formats[view.format] : formatNumber;
  const dims = data.columns.length - (definition.query.measures?.length || 1);
  const yAt = view.y ? data.columns.findIndex((c) => c.name === view.y) : dims;
  const value = (row: readonly unknown[]) => {
    const v = row[yAt < 0 ? dims : yAt];
    return typeof v === "number" ? v : null;
  };

  if (view.type === "number") return <NumberTile value={data.rows[0] ? value(data.rows[0]) : null} format={format} />;

  const xAt = Math.max(0, view.x ? data.columns.findIndex((c) => c.name === view.x) : 0);
  const xColumn = data.columns[xAt];
  if (data.rows.length === 0 || data.rows.every((row) => !value(row))) return <p className="ncf-muted">{t("reports.empty")}</p>;

  if (view.type === "table" && xColumn?.name === "customerId") {
    return <TopGuests rows={data.rows.map((row) => ({ customerId: String(row[xAt]), visits: value(row) ?? 0 }))} />;
  }

  const labels = { none: "—", noLocation: t("reports.noLocation"), noCashier: t("reports.noCashier"), deleted: t("reports.deleted") };
  const label = (column: ReportColumn | undefined, v: unknown): string => {
    const named = categoryLabel(names, column?.name, v, labels);
    if (named !== undefined) return named;
    if (column?.type === "weekday") return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2024, 0, Number(v)));
    if (typeof v === "boolean") return v ? t("reports.yes") : t("reports.no");
    if (column?.type !== "time" || typeof v !== "string") return v === null || v === undefined ? "—" : valueLabel(t, String(v));
    switch (definition.query.timeGrain) {
      case "hour":
        return formatDate(v, { dateStyle: "short", timeStyle: "short", timeZone });
      case "week":
        return t("reports.weekOf", { date: formatDate(v, { dateStyle: "medium", timeZone }) });
      case "month":
        return formatDate(v, { month: "long", year: "numeric", timeZone });
      default:
        return formatDate(v, { dateStyle: "medium", timeZone });
    }
  };
  const header = (column: ReportColumn | undefined): string => {
    const kind = nameKindOf(column?.name);
    if (kind) return t(headerOfKind[kind]);
    if (column?.type === "weekday") return t("reports.weekday");
    if (column?.type === "time") return t("reports.period");
    return fieldLabel(t, column?.name ?? "");
  };
  // A table shows every dimension; a chart shows its x only.
  const others = view.type === "table" ? data.columns.slice(0, Math.max(dims, 0)).flatMap((c, i) => (i === xAt ? [] : [{ column: c, at: i }])) : [];
  const values = data.rows.map((row) => value(row) ?? 0);
  const rows = data.rows.map((row) => ({
    label: label(xColumn, row[xAt]),
    ...(others.length > 0 ? { cells: others.map((o) => label(o.column, row[o.at])) } : {}),
    value: format(value(row) ?? 0),
  }));
  const columns = [header(xColumn), ...others.map((o) => header(o.column)), textFor(definition.title, locale)];
  return (
    <>
      {view.type === "line" ? <LineChart values={values} domain={view.format === "rating" ? ratingAxis : undefined} /> : view.type === "bar" ? <BarChart values={values} /> : null}
      <DataTable columns={columns} rows={rows} visible={view.type === "table"} />
      {data.truncated ? <p className="ncf-muted">{t("reports.truncated")}</p> : null}
    </>
  );
}

type ReportsKey = keyof (typeof reportsMessages)["ru"];
type ReportsT = Translate<(typeof reportsMessages)["ru"]>;

function has(key: string): key is ReportsKey {
  return key in reportsMessages.ru;
}

/** A builder field name in words (the raw name when there is none). */
export function fieldLabel(t: ReportsT, name: string): string {
  const key = `field.${name}`;
  return has(key) ? t(key) : name;
}

/** An enum value (operation kind, status, notification kind) in words; other text as is. */
export function valueLabel(t: ReportsT, value: string): string {
  const key = `value.${value}`;
  return has(key) ? t(key) : value;
}
