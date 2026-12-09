import { Field, Notice, Spinner, Stack, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useIsOwner, useSignedIn } from "../../app/session.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { formatRubles } from "../../shared/money.ts";
import { programLabel } from "../../shared/programs.ts";
import type { Operation, ProgramEntity } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { kinds, loadOperationLog, maxRows, periods, type Kind, type OperationFilters, type OperationLog, type Period } from "./load-operations.ts";
import { operationsMessages } from "./messages.ts";
import "./operations.css";

/** `/operations`: read-only Operation log (Owner: everything; Cashier: what the server lets them see). */
export function OperationsPage() {
  const t = useT(operationsMessages);
  const sdk = useSdk();
  const owner = useIsOwner();
  const [filters, setFilters] = useState<OperationFilters>({ period: "-7d", kind: "", programId: "" });
  const loadPrograms = useCallback(async () => (await listAll<ProgramEntity>(sdk, "program")).items, [sdk]);
  const programs = useLoad(loadPrograms, "operations programs");
  const loadLog = useCallback(() => loadOperationLog(sdk, filters, owner), [sdk, filters, owner]);
  const { state, reload } = useLoad(loadLog, "operations");
  const programList = programs.state.status === "ready" ? programs.state.data : [];
  const set = (patch: Partial<OperationFilters>) => setFilters((current) => ({ ...current, ...patch }));

  return (
    <Stack gap={3}>
      <h1>{t("ops.title")}</h1>
      <Stack direction="row" gap={3} wrap className="ncf-ops__filters">
        <Select label={t("ops.period")} value={filters.period} onChange={(period) => set({ period: period as Period })} options={periods.map((p) => [p, t(`period.${p}`)])} />
        <Select
          label={t("ops.kind")}
          value={filters.kind}
          onChange={(kind) => set({ kind: kind as Kind | "" })}
          options={[["", t("ops.all")], ...kinds.map((k): [string, string] => [k, t(`kind.${k}`)])]}
        />
        <Select
          label={t("ops.program")}
          value={filters.programId}
          onChange={(programId) => set({ programId })}
          options={[["", t("ops.all")], ...programList.map((p): [string, string] => [p.id, programLabel(p)])]}
        />
      </Stack>
      {state.status === "loading" ? <Spinner /> : null}
      {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
      {state.status === "ready" ? <OperationTable log={state.data} /> : null}
    </Stack>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: [string, string][] }) {
  return (
    <Field label={label}>
      {(control) => (
        <select {...control} className="ncf-input" value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map(([optionValue, text]) => (
            <option key={optionValue} value={optionValue}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function OperationTable({ log }: { log: OperationLog }) {
  const t = useT(operationsMessages);
  const { formatDate, formatNumber } = useFormatters();
  const { locale } = useLocale();
  const { staff: me } = useSignedIn();
  if (log.operations.length === 0) return <p className="ncf-muted">{t("ops.empty")}</p>;

  const staffName = (operation: Operation) => {
    if (!operation.staffId) return "—";
    if (operation.staffId === me.id) return t("ops.you");
    return log.staff[operation.staffId] ?? "—";
  };
  const signed = (amount: number) => (amount > 0 ? `+${formatNumber(amount)}` : formatNumber(amount));

  return (
    <>
      {log.truncated ? <Notice tone="warning">{t("ops.truncated", { count: maxRows })}</Notice> : null}
      <div className="ncf-ops__scroll">
        <table className="ncf-ops">
          <thead>
            <tr>
              <th scope="col">{t("col.time")}</th>
              <th scope="col">{t("col.kind")}</th>
              <th scope="col">{t("col.amount")}</th>
              <th scope="col">{t("col.receipt")}</th>
              <th scope="col">{t("col.customer")}</th>
              <th scope="col">{t("col.register")}</th>
              <th scope="col">{t("col.staff")}</th>
              <th scope="col">{t("col.reason")}</th>
            </tr>
          </thead>
          <tbody>
            {log.operations.map((operation) => (
              <tr key={operation.id}>
                <td>
                  <time dateTime={operation.createdAt}>{formatDate(operation.createdAt)}</time>
                </td>
                <td>{t(`kind.${operation.kind}`)}</td>
                <td className="ncf-ops__amount">{signed(operation.amount)}</td>
                <td className="ncf-ops__amount">{operation.receiptAmount !== undefined ? formatRubles(operation.receiptAmount, locale) : ""}</td>
                <td>{log.markers[operation.customerId] ?? "—"}</td>
                <td>{operation.registerId ? (log.registers[operation.registerId] ?? "—") : "—"}</td>
                <td>{staffName(operation)}</td>
                <td>{operation.reason ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
