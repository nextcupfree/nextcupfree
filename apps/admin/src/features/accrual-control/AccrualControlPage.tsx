// `/reports/accruals` (Owner): Accruals of Cashiers worth a question, found in the browser from report queries.
import type { Client } from "@nextcupfree/sdk";
import { Field, Notice, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { Link, useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { customerMarkers } from "../../shared/customer-markers.ts";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { Location } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { loadNames, reportTimeZone, type NameKind, type Names } from "../reports/index.ts";
import { AccrualList } from "./AccrualList.tsx";
import { loadRows, periods, type Period } from "./load-signals.ts";
import { accrualControlMessages } from "./messages.ts";
import { findManyToOne, findWithoutScan, manyInDay, manyInWeek, scanBeforeMinutes, type ManyToOneSignal, type WithoutScanSignal } from "./signals.ts";
import { SignalTable } from "./SignalTable.tsx";
import "./accrual-control.css";

type Signals = { many: ManyToOneSignal[]; withoutScan: WithoutScanSignal[]; names: Names; markers: Record<string, string>; timeZone: string };

/** `null` when the period has more rows than the server can return. */
async function loadSignals(sdk: Client, period: Period, meId: string): Promise<Signals | null> {
  const locations = (await listAll<Location>(sdk, "location")).items;
  const timeZone = reportTimeZone(locations);
  const rows = await loadRows(sdk, { period, meId, now: Date.now() });
  if (!rows) return null;
  const many = findManyToOne(rows.accruals, timeZone);
  const withoutScan = findWithoutScan(rows.accruals, rows.scans);
  const customerIds = [...many.map((s) => s.customerId), ...withoutScan.flatMap((s) => s.accruals.map((a) => a.customerId))];
  if (customerIds.length === 0) return { many, withoutScan, names: {}, markers: {}, timeZone };
  const [names, markers] = await Promise.all([loadNames(sdk, ["staff", "register", "program"]), customerMarkers(sdk, customerIds, "accrual signals", { required: true })]);
  return { many, withoutScan, names, markers, timeZone };
}

export function AccrualControlPage() {
  const t = useT(accrualControlMessages);
  const sdk = useSdk();
  const { staff: me } = useSignedIn();
  const [search, setSearch] = useSearchParams();
  const period = periods.find((p) => String(p) === search.get("period")) ?? periods[0];
  const load = useCallback(() => loadSignals(sdk, period, me.id), [sdk, period, me.id]);
  const { state, reload } = useLoad(load, "accrual signals", String(period));

  return (
    <Stack gap={3}>
      <Link to="/reports">{t("control.back")}</Link>
      <h1>{t("control.title")}</h1>
      <p>{t("control.intro")}</p>
      <Field label={t("control.period")}>
        {(control) => (
          <select {...control} className="ncf-input" value={period} onChange={(event) => setSearch({ period: event.target.value }, { replace: true })}>
            {periods.map((p) => (
              <option key={p} value={p}>
                {t("control.days", { count: p })}
              </option>
            ))}
          </select>
        )}
      </Field>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? state.data ? <SignalSections signals={state.data} /> : <Notice>{t("control.incomplete")}</Notice> : null}
    </Stack>
  );
}

function SignalSections({ signals: { many, withoutScan, names, markers, timeZone } }: { signals: Signals }) {
  const t = useT(accrualControlMessages);
  const { formatNumber } = useFormatters();
  // A failed list gives "—"; an id missing from a loaded list is something deleted.
  const nameOf = (kind: NameKind, id: string, deleted: string) => (names[kind] ? (names[kind].get(id) ?? deleted) : "—");
  const cashierName = (id: string) => nameOf("staff", id, t("name.deletedCashier"));
  const guestName = (id: string) => markers[id] ?? t("name.deletedGuest");
  const registerName = (id: string | null) => (id === null ? "—" : nameOf("register", id, t("name.deleted")));
  const severalPrograms = new Set(many.map((s) => s.programId)).size > 1;

  return (
    <>
      <SignalTable
        title={t("many.title")}
        hint={t("many.hint", { day: manyInDay, week: manyInWeek })}
        columns={[t("col.cashier"), t("col.guest"), ...(severalPrograms ? [t("col.program")] : []), t("many.day"), t("many.week")]}
        rows={many.map((s) => {
          const program = severalPrograms ? [nameOf("program", s.programId, t("name.deleted"))] : [];
          const who = [cashierName(s.staffId), guestName(s.customerId), ...program];
          return {
            key: `${s.staffId} ${s.customerId} ${s.programId}`,
            name: who.join(", "),
            cells: [...who, formatNumber(s.mostInDay), formatNumber(s.mostInWeek)],
            details: (label) => <AccrualList accruals={s.accruals} label={label} timeZone={timeZone} registerName={registerName} />,
          };
        })}
      />
      <SignalTable
        title={t("scan.title")}
        hint={t("scan.hint", { minutes: scanBeforeMinutes })}
        columns={[t("col.cashier"), t("scan.share")]}
        rows={withoutScan.map((s) => ({
          key: s.staffId,
          name: cashierName(s.staffId),
          cells: [cashierName(s.staffId), t("scan.count", { count: formatNumber(s.accruals.length), total: formatNumber(s.total) })],
          details: (label) => <AccrualList accruals={s.accruals} label={label} timeZone={timeZone} registerName={registerName} guestName={guestName} />,
        }))}
      />
    </>
  );
}
