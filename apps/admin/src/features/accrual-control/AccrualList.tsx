import { Spinner, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { formatRubles } from "../../shared/money.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { loadAccrualDetails } from "./load-signals.ts";
import { accrualControlMessages } from "./messages.ts";
import type { Accrual } from "./signals.ts";

/** Accruals listed at most: the signal itself already gives the number. */
const maxListed = 50;

export type AccrualListProps = {
  /** Newest first. */
  accruals: readonly Accrual[];
  label: string;
  timeZone: string;
  registerName: (id: string | null) => string;
  /** Adds a column with the guest of each Accrual. */
  guestName?: (customerId: string) => string;
};

/** The Accruals behind a signal; their Registers, amounts and receipts load when the list opens. */
export function AccrualList({ accruals, label, timeZone, registerName, guestName }: AccrualListProps) {
  const t = useT(accrualControlMessages);
  const sdk = useSdk();
  const { locale } = useLocale();
  const { formatDate, formatNumber } = useFormatters();
  const load = useCallback(() => loadAccrualDetails(sdk, accruals.slice(0, maxListed)), [sdk, accruals]);
  const { state, reload } = useLoad(load, "accrual details");
  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  return (
    <>
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{t("col.time")}</th>
            {guestName ? <th scope="col">{t("col.guest")}</th> : null}
            <th scope="col">{t("col.register")}</th>
            <th scope="col">{t("col.amount")}</th>
            <th scope="col">{t("col.receipt")}</th>
          </tr>
        </thead>
        <tbody>
          {state.data.map((a) => (
            <tr key={a.id}>
              <td>
                <time dateTime={new Date(a.at).toISOString()}>{formatDate(a.at, "dateTime", timeZone)}</time>
              </td>
              {guestName ? <td>{guestName(a.customerId)}</td> : null}
              <td>{registerName(a.registerId)}</td>
              <td className="ncf-signals__number">{a.amount === null ? "—" : `+${formatNumber(a.amount)}`}</td>
              <td className="ncf-signals__number">{a.receiptAmount === null ? "" : formatRubles(a.receiptAmount, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {accruals.length > maxListed ? <p className="ncf-muted">{t("list.newest", { count: maxListed })}</p> : null}
    </>
  );
}
