import type { Client } from "@nextcupfree/sdk";
import { Button, Field, Notice, Spinner, Stack, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useCallback, useState } from "react";
import { useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { customerMarkers } from "../../shared/customer-markers.ts";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { formatRubles } from "../../shared/money.ts";
import type { PackStatus, PrepaidPack } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { loadNames } from "../reports/index.ts";
import { loadPack } from "./load-pack.ts";
import { packsMessages } from "./messages.ts";
import { RefundForm } from "./RefundForm.tsx";

const pageSize = 50;
const statuses: PackStatus[] = ["active", "used", "refunded", "cancelled", "forfeited"];

type SoldList = {
  /** One load of the list: a late next page must not join the list of another filter. */
  listId: symbol;
  /** Newest first, as the server lists them. */
  items: PrepaidPack[];
  nextCursor: string | undefined;
  markers: Record<string, string>;
};

async function loadPage(sdk: Client, status: PackStatus | undefined, cursor?: string): Promise<Omit<SoldList, "listId">> {
  const page = await sdk.entities.list("prepaid-pack", {
    limit: pageSize,
    ...(status ? { filter: [{ field: "status", op: "eq" as const, value: status }] } : {}),
    ...(cursor ? { cursor } : {}),
  });
  const items = page.items as PrepaidPack[];
  const markers = await customerMarkers(sdk, items.map((p) => p.customerId), "sold packs");
  return { items, nextCursor: page.nextCursor, markers };
}

/** Sold packs, filtered by `?status=`; the Owner records a refund of an active one here. */
export function SoldPacks({ onRefunded }: { onRefunded: () => void }) {
  const t = useT(packsMessages);
  const { locale } = useLocale();
  const { formatDate } = useFormatters();
  const sdk = useSdk();
  const [search, setSearch] = useSearchParams();
  const status = statuses.find((s) => s === search.get("status"));
  const load = useCallback(async (): Promise<SoldList> => ({ listId: Symbol(), ...(await loadPage(sdk, status)) }), [sdk, status]);
  const { state, reload, setData } = useLoad(load, "sold packs", status ?? "all");
  const loadStaff = useCallback(async () => (await loadNames(sdk, ["staff"])).staff, [sdk]);
  const staff = useLoad(loadStaff, "pack sellers");
  const [refunding, setRefunding] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState<unknown>(null);
  const [closed, setClosed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);

  const replace = (pack: PrepaidPack) => setData((data) => ({ ...data, items: data.items.map((p) => (p.id === pack.id ? pack : p)) }));

  const onClosed = () => {
    setRefunding(null);
    setClosed(true);
    reload();
    onRefunded();
  };

  /** The Owner pays out what the form suggests, so it opens with the servings left now. */
  const openRefund = async (id: string) => {
    setOpening(id);
    setRefunding(null);
    setOpenError(null);
    setClosed(false);
    try {
      const pack = await loadPack(sdk, id);
      if (pack.status !== "active") return onClosed();
      replace(pack);
      setRefunding(id);
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] pack to refund failed", protocolCode(cause));
      setOpenError(cause);
    } finally {
      setOpening(null);
    }
  };

  const more = async ({ listId, nextCursor }: SoldList) => {
    if (!nextCursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await loadPage(sdk, status, nextCursor);
      setData((current) => {
        if (current.listId !== listId) return current;
        const known = new Set(current.items.map((p) => p.id));
        return { ...current, items: [...current.items, ...page.items.filter((p) => !known.has(p.id))], nextCursor: page.nextCursor, markers: { ...current.markers, ...page.markers } };
      });
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] sold packs page failed", protocolCode(cause));
      setMoreError(cause);
    } finally {
      setLoadingMore(false);
    }
  };

  const sellers = staff.state.status === "ready" ? staff.state.data : undefined;
  const seller = (id: string) => (sellers ? (sellers.get(id) ?? t("name.deleted")) : "—");
  const statusText = (p: PrepaidPack) => (p.refundAmount !== undefined ? t("sold.refunded", { amount: formatRubles(p.refundAmount, locale) }) : t(`status.${p.status}`));
  const chosen = state.status === "ready" ? state.data.items.find((p) => p.id === refunding && p.status === "active") : undefined;

  return (
    <section aria-label={t("sold.title")}>
      <Stack gap={3}>
        <h2>{t("sold.title")}</h2>
        <Field label={t("sold.filter")}>
          {(control) => (
            <select
              {...control}
              className="ncf-input"
              value={status ?? ""}
              onChange={(event) => {
                setRefunding(null);
                setOpenError(null);
                setClosed(false);
                setSearch(event.target.value ? { status: event.target.value } : {}, { replace: true });
              }}
            >
              <option value="">{t("sold.all")}</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {t(`status.${s}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {state.status === "loading" ? <Spinner /> : null}
        {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
        {state.status === "ready" && state.data.items.length === 0 ? <p className="ncf-muted">{t("sold.empty")}</p> : null}
        {closed ? <Notice tone="warning">{t("refuse.closed")}</Notice> : null}
        {openError ? <ErrorNotice error={openError} /> : null}
        {chosen ? (
          <RefundForm
            key={chosen.id}
            pack={chosen}
            onDone={(pack) => {
              setRefunding(null);
              replace(pack);
              onRefunded();
            }}
            onChanged={replace}
            onClosed={onClosed}
            onCancel={() => setRefunding(null)}
          />
        ) : null}
        {state.status === "ready" && state.data.items.length > 0 ? (
          <div style={{ overflowX: "auto" }}>
            <table className="ncf-table" aria-label={t("sold.title")}>
              <thead>
                <tr>
                  {(["sold", "guest", "name", "left", "price", "status", "seller"] as const).map((c) => (
                    <th key={c} scope="col">
                      {t(`col.${c}`)}
                    </th>
                  ))}
                  <th scope="col">
                    <span className="ncf-visually-hidden">{t("col.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {state.data.items.map((pack) => (
                  <tr key={pack.id}>
                    <td>{formatDate(pack.createdAt)}</td>
                    <td>{state.data.markers[pack.customerId] ?? "—"}</td>
                    <td>{pack.title}</td>
                    <td>{t("sold.leftOf", { left: pack.left, units: pack.units })}</td>
                    <td>{formatRubles(pack.price.amount, locale)}</td>
                    <td>{statusText(pack)}</td>
                    <td>{seller(pack.staffId)}</td>
                    <td>
                      {pack.status === "active" ? (
                        <Button variant="ghost" loading={opening === pack.id} disabled={opening !== null} onClick={() => void openRefund(pack.id)}>
                          {t("sold.refund")}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {moreError ? <ErrorNotice error={moreError} /> : null}
        {state.status === "ready" && state.data.nextCursor ? (
          <div>
            <Button variant="secondary" loading={loadingMore} onClick={() => void more(state.data)}>
              {t("sold.more")}
            </Button>
          </div>
        ) : null}
      </Stack>
    </section>
  );
}
