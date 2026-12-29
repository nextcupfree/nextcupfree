// `/reports/came-back` (Owner): guests who came after a Broadcast or a Reminder, counted in the browser
// from report queries.
import type { Client } from "@nextcupfree/sdk";
import { Field, Notice, Spinner, Stack, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useId, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { formatRubles } from "../../shared/money.ts";
import type { Broadcast, Location } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { reportTimeZone } from "../reports/index.ts";
import { awayDays, countCameBack, visitDays, type CameBack, type MessageRow } from "./came-back.ts";
import { loadRows, periods, type Period, type ReminderKind } from "./load-came-back.ts";
import { cameBackMessages } from "./messages.ts";
import "./came-back.css";

type Report = CameBack & { titles: ReadonlyMap<string, string>; timeZone: string };

/** `null` when the period has more rows than the server can return. */
async function loadReport(sdk: Client, period: Period): Promise<Report | null> {
  const timeZone = reportTimeZone((await listAll<Location>(sdk, "location")).items);
  const now = Date.now();
  const rows = await loadRows(sdk, { period, now });
  if (!rows) return null;
  const report = countCameBack(rows, { timeZone, now });
  const broadcasts = report.rows.some((row) => row.broadcastId !== null) ? (await listAll<Broadcast>(sdk, "broadcast")).items : [];
  return { ...report, titles: new Map(broadcasts.map((b) => [b.id, b.title])), timeZone };
}

export function CameBackPage() {
  const t = useT(cameBackMessages);
  const sdk = useSdk();
  const [search, setSearch] = useSearchParams();
  const period = periods.find((p) => String(p) === search.get("period")) ?? periods[0];
  const load = useCallback(() => loadReport(sdk, period), [sdk, period]);
  const { state, reload } = useLoad(load, "came-back report", String(period));

  return (
    <Stack gap={3}>
      <Link to="/reports">{t("page.back")}</Link>
      <h1>{t("page.title")}</h1>
      <p>{t("page.intro", { days: visitDays })}</p>
      <Field label={t("page.period")}>
        {(control) => (
          <select {...control} className="ncf-input" value={period} onChange={(event) => setSearch({ period: event.target.value }, { replace: true })}>
            {periods.map((p) => (
              <option key={p} value={p}>
                {t("page.days", { count: p })}
              </option>
            ))}
          </select>
        )}
      </Field>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? <ReportView report={state.data} /> : null}
    </Stack>
  );
}

function ReportView({ report }: { report: Report | null }) {
  const t = useT(cameBackMessages);
  if (!report) return <Notice>{t("page.incomplete")}</Notice>;
  if (report.rows.length === 0) {
    return (
      <>
        <p>{t("empty.text")}</p>
        <Stack direction="row" gap={3} wrap>
          <Link to="/broadcasts">{t("empty.broadcasts")}</Link>
          <Link to="/programs">{t("empty.reminders")}</Link>
        </Stack>
      </>
    );
  }
  return (
    <>
      <Totals report={report} />
      <MessageTable report={report} />
    </>
  );
}

function Tile({ title, value, children }: { title: string; value: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="ncf-came-back__tile" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="ncf-came-back__number">{value}</p>
      <p className="ncf-muted">{children}</p>
    </section>
  );
}

function Totals({ report }: { report: Report }) {
  const t = useT(cameBackMessages);
  const { locale } = useLocale();
  const { formatNumber } = useFormatters();
  return (
    <div className="ncf-came-back__tiles">
      <Tile title={t("total.cameBack")} value={formatNumber(report.cameBack)}>
        {t("total.cameBackHint", { away: formatNumber(report.away), days: awayDays })}
      </Tile>
      {report.receipts > 0 ? (
        <Tile title={t("total.receipts")} value={formatRubles(report.receipts, locale)}>
          {t("total.receiptsHint")}
        </Tile>
      ) : null}
    </div>
  );
}

function MessageTable({ report }: { report: Report }) {
  const t = useT(cameBackMessages);
  const { locale } = useLocale();
  const { formatDate, formatNumber } = useFormatters();
  const id = useId();
  const withReceipts = report.receipts > 0;
  const nameOf = (row: MessageRow) =>
    row.broadcastId === null ? t(`kind.${row.kind as ReminderKind}`) : (report.titles.get(row.broadcastId) ?? t("name.deletedBroadcast"));

  return (
    <section className="ncf-came-back" aria-labelledby={id}>
      <h2 id={id}>{t("table.title")}</h2>
      <p className="ncf-muted">{t("table.hint", { days: awayDays })}</p>
      <div className="ncf-came-back__scroll">
        <table aria-labelledby={id}>
          <thead>
            <tr>
              <th scope="col">{t("col.message")}</th>
              <th scope="col">{t("col.sent")}</th>
              <th scope="col">{t("col.came")}</th>
              <th scope="col">{t("col.away")}</th>
              <th scope="col">{t("col.cameBack")}</th>
              {withReceipts ? <th scope="col">{t("col.receipts")}</th> : null}
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr key={row.broadcastId ?? row.kind}>
                <th scope="row">
                  {nameOf(row)}
                  <span className="ncf-muted ncf-came-back__note">{t("row.lastSent", { date: formatDate(row.lastSentAt, "date", report.timeZone) })}</span>
                  {row.counting ? <span className="ncf-muted ncf-came-back__note">{t("row.counting", { days: visitDays })}</span> : null}
                </th>
                <td>{formatNumber(row.sent)}</td>
                <td>{formatNumber(row.came)}</td>
                <td>{formatNumber(row.away)}</td>
                <td>{formatNumber(row.cameBack)}</td>
                {withReceipts ? <td>{row.receipts > 0 ? formatRubles(row.receipts, locale) : "—"}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
