import { Field, Spinner, Stack, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useEffect, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { formatRubles } from "../../shared/money.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { loadNames } from "../reports/index.ts";
import { packsMessages } from "./messages.ts";
import { loadOwed, loadStaffTotals, periods, type Period } from "./totals.ts";

/** Units still owed to guests, and entries by Staff member for a period. `refreshKey` changes after a refund. */
export function PackTotals({ refreshKey }: { refreshKey: number }) {
  const t = useT(packsMessages);
  const { locale } = useLocale();
  const { formatNumber } = useFormatters();
  const sdk = useSdk();
  const [period, setPeriod] = useState<Period>(30);
  const load = useCallback(async () => {
    const [owed, lines, names] = await Promise.all([loadOwed(sdk), loadStaffTotals(sdk, period), loadNames(sdk, ["staff"])]);
    return { owed, lines, staff: names.staff };
  }, [sdk, period]);
  const { state, reload } = useLoad(load, "pack totals");
  useEffect(() => {
    if (refreshKey > 0) reload();
  }, [refreshKey, reload]);

  return (
    <section aria-label={t("totals.title")}>
      <Stack gap={3}>
        <h2>{t("totals.title")}</h2>
        {state.status === "loading" ? <Spinner /> : null}
        {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
        {state.status === "ready" ? <p className="ncf-packs-owed">{t("totals.owed", { units: formatNumber(state.data.owed) })}</p> : null}
        <Field label={t("totals.period")}>
          {(control) => (
            <select {...control} className="ncf-input" value={period} onChange={(event) => setPeriod(periods.find((p) => String(p) === event.target.value) ?? 30)}>
              {periods.map((p) => (
                <option key={p} value={p}>
                  {t("totals.days", { count: p })}
                </option>
              ))}
            </select>
          )}
        </Field>
        {state.status === "ready" && state.data.lines.length === 0 ? <p className="ncf-muted">{t("totals.empty")}</p> : null}
        {state.status === "ready" && state.data.lines.length > 0 ? (
          <>
            <div style={{ overflowX: "auto" }}>
              <table className="ncf-table" aria-label={t("totals.title")}>
                <thead>
                  <tr>
                    {(["cashier", "sales", "sum", "used", "undone", "refunds"] as const).map((c) => (
                      <th key={c} scope="col">
                        {t(`col.${c}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state.data.lines.map((line) => (
                    <tr key={line.staffId}>
                      {/* A failed Staff list gives "—"; an id missing from it is a deleted Cashier. */}
                      <td>{state.data.staff ? (state.data.staff.get(line.staffId) ?? t("name.deleted")) : "—"}</td>
                      <td>{formatNumber(line.sold)}</td>
                      <td>{formatRubles(line.soldAmount, locale)}</td>
                      <td>{formatNumber(line.used)}</td>
                      <td>{formatNumber(line.undone)}</td>
                      <td>{formatRubles(line.refunded, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="ncf-muted">{t("totals.hint")}</p>
          </>
        ) : null}
      </Stack>
    </section>
  );
}
