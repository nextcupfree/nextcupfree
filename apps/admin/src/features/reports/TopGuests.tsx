// Top guests: Customer ids with their visit counts, shown with Guest markers loaded in one list call.
import { GuestMarker, Spinner, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import type { CustomerEntity } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { reportsMessages } from "./messages.ts";

export function TopGuests({ rows }: { rows: readonly { customerId: string; visits: number }[] }) {
  const t = useT(reportsMessages);
  const { formatNumber } = useFormatters();
  const sdk = useSdk();
  const ids = rows.map((r) => r.customerId).join(",");
  const load = useCallback(async () => {
    const list = ids.split(",").filter(Boolean);
    if (list.length === 0) return new Map<string, string>();
    const page = await sdk.entities.list("customer", { filter: [{ field: "id", op: "in", value: list }], limit: list.length });
    return new Map((page.items as CustomerEntity[]).map((c) => [c.id, c.marker]));
  }, [sdk, ids]);
  const { state, reload } = useLoad(load, "top guests");

  if (state.status === "loading") return <Spinner size="s" />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  return (
    <ol className="ncf-top-guests">
      {rows.map((row) => {
        const marker = state.data.get(row.customerId);
        return (
          <li key={row.customerId}>
            {marker ? <GuestMarker marker={marker} /> : <span className="ncf-muted">{t("reports.deletedGuest")}</span>}
            <span>{t("reports.visits", { count: formatNumber(row.visits) })}</span>
          </li>
        );
      })}
    </ol>
  );
}
