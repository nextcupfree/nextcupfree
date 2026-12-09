// One report of the Statistics page: runs its definition on its own and shows a number, a ratio, a chart or top guests.
import type { ReportDefinition } from "@nextcupfree/reports";
import { Card, Spinner, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useId } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { useLoad } from "../../shared/useLoad.ts";
import { BarChart } from "./charts/BarChart.tsx";
import { DataTable } from "./charts/DataTable.tsx";
import { LineChart } from "./charts/LineChart.tsx";
import { reportsMessages } from "./messages.ts";
import { categoryLabel, nameKindOf, type Names } from "./names.ts";
import { NumberTile, RatioTile } from "./NumberTile.tsx";
import { runReport, type ReportData } from "./run-report.ts";
import { TopGuests } from "./TopGuests.tsx";

export type ReportCardProps = {
  definition: ReportDefinition;
  timeZone: string;
  features: readonly string[];
  /** Names of Location, Register, Staff and Program ids on the x axis. */
  names?: Names;
};

const noNames: Names = {};

export function ReportCard({ definition, timeZone, features, names = noNames }: ReportCardProps) {
  const t = useT(reportsMessages);
  const { locale } = useLocale();
  const sdk = useSdk();
  const headingId = useId();
  const load = useCallback(() => runReport(sdk, definition, { timeZone, features }), [sdk, definition, timeZone, features]);
  const { state, reload } = useLoad(load, `report ${definition.id}`);

  let body;
  if (state.status === "loading") body = <Spinner />;
  else if (state.status === "error") body = <ErrorNotice error={state.error} onRetry={reload} />;
  else if (state.data.state === "locked") body = <p className="ncf-muted">🔒 {t("reports.locked")}</p>;
  else if (state.data.state === "ratio") body = <RatioTile {...state.data} />;
  else body = <ReportBody definition={definition} data={state.data.data} timeZone={timeZone} names={names} />;

  return (
    <Card>
      <section className="ncf-report" aria-labelledby={headingId}>
        <h2 id={headingId}>{definition.title[locale]}</h2>
        {definition.description ? <p className="ncf-muted ncf-report__description">{definition.description[locale]}</p> : null}
        {body}
      </section>
    </Card>
  );
}

type ReportBodyProps = { definition: ReportDefinition; data: ReportData; timeZone: string; names: Names };

const headerOfKind = { location: "reports.location", register: "reports.register", staff: "reports.cashier", program: "reports.program" } as const;

export function ReportBody({ definition, data, timeZone, names }: ReportBodyProps) {
  const t = useT(reportsMessages);
  const { locale } = useLocale();
  const { formatNumber, formatDate } = useFormatters();
  const { view } = definition;
  const dims = data.columns.length - (definition.query.measures?.length || 1);
  const yAt = view.y ? data.columns.findIndex((c) => c.name === view.y) : dims;
  const value = (row: readonly unknown[]) => {
    const v = row[yAt < 0 ? dims : yAt];
    return typeof v === "number" ? v : null;
  };

  if (view.type === "number") return <NumberTile value={data.rows[0] ? value(data.rows[0]) : null} />;

  const xAt = Math.max(0, view.x ? data.columns.findIndex((c) => c.name === view.x) : 0);
  const xColumn = data.columns[xAt];
  if (data.rows.length === 0 || data.rows.every((row) => !value(row))) return <p className="ncf-muted">{t("reports.empty")}</p>;

  if (view.type === "table" && xColumn?.name === "customerId") {
    return <TopGuests rows={data.rows.map((row) => ({ customerId: String(row[xAt]), visits: value(row) ?? 0 }))} />;
  }

  const labels = { none: "—", noLocation: t("reports.noLocation"), noCashier: t("reports.noCashier"), deleted: t("reports.deleted") };
  const label = (v: unknown): string => {
    const named = categoryLabel(names, xColumn?.name, v, labels);
    if (named !== undefined) return named;
    if (xColumn?.type === "weekday") return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2024, 0, Number(v)));
    if (xColumn?.type !== "time" || typeof v !== "string") return v === null || v === undefined ? "—" : String(v);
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
  const values = data.rows.map((row) => value(row) ?? 0);
  const rows = data.rows.map((row) => ({ label: label(row[xAt]), value: formatNumber(value(row) ?? 0) }));
  const kind = nameKindOf(xColumn?.name);
  const xHeader = kind ? t(headerOfKind[kind]) : xColumn?.type === "weekday" ? t("reports.weekday") : t("reports.period");
  const columns = [xHeader, definition.title[locale]] as const;
  return (
    <>
      {view.type === "line" ? <LineChart values={values} /> : view.type === "bar" ? <BarChart values={values} /> : null}
      <DataTable columns={columns} rows={rows} visible={view.type === "table"} />
      {data.truncated ? <p className="ncf-muted">{t("reports.truncated")}</p> : null}
    </>
  );
}
