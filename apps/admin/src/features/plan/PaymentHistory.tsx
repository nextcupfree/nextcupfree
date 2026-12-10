import { useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { listAll } from "../../shared/entities.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { formatPrice } from "../../shared/plan.ts";
import type { PlanPayment } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { planMessages } from "./messages.ts";
import { periodName } from "./offers.ts";

/** Payments shown: the latest ones (the list comes oldest first). */
const shown = 20;

/** The latest Plan payments of the business; nothing while there are none. */
export function PaymentHistory({ version }: { version: number }) {
  const t = useT(planMessages);
  const { formatDate } = useFormatters();
  const { locale } = useLocale();
  const sdk = useSdk();
  // `version` grows when a payment settles on this page: the list loads again.
  const load = useCallback(async () => {
    void version;
    const { items } = await listAll<PlanPayment>(sdk, "plan-payment");
    return items.slice(-shown).reverse();
  }, [sdk, version]);
  const { state, reload } = useLoad(load, "plan payments");

  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  if (state.status !== "ready" || state.data.length === 0) return null;
  return (
    <section aria-label={t("history.title")}>
      <h2>{t("history.title")}</h2>
      <div className="ncf-plan-history">
        <table className="ncf-table">
          <thead>
            <tr>
              <th scope="col">{t("history.date")}</th>
              <th scope="col">{t("history.period")}</th>
              <th scope="col">{t("history.amount")}</th>
              <th scope="col">{t("history.status")}</th>
            </tr>
          </thead>
          <tbody>
            {state.data.map((p) => (
              <tr key={p.id}>
                <td>{formatDate(p.createdAt)}</td>
                <td>{periodName({ id: p.offerId, days: p.days }, t)}</td>
                <td>{formatPrice(p.price, locale)}</td>
                <td>{t(`status.${p.status}`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
