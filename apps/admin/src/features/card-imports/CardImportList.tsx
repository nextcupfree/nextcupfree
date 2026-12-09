import { Button, Field, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback, useEffect, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { programLabel } from "../../shared/programs.ts";
import type { CardImport, CardImportLink, CardImportStatus, ProgramEntity, QueryFilter } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { LinkDialog } from "./LinkDialog.tsx";
import { cardImportsMessages } from "./messages.ts";

const statuses: CardImportStatus[] = ["waiting", "claimed", "expired"];
/** The list pages oldest first (the protocol has no sort), so past this many rows the newest stay hidden. */
const shown = 1000;
/** The label search waits for a pause in typing: one request instead of one per key. */
const searchDelayMs = 300;

/** Card imports of the business, newest first, with a status filter and a label search on the server. */
export function CardImportList({ programs, version }: { programs: ProgramEntity[]; version: number }) {
  const t = useT(cardImportsMessages);
  const sdk = useSdk();
  const { formatDate } = useFormatters();
  const { confirm, dialog } = useConfirm();
  const [status, setStatus] = useState<CardImportStatus | "">("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [link, setLink] = useState<CardImportLink | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), searchDelayMs);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    void version;
    const filter: QueryFilter[] = [];
    if (status) filter.push({ field: "status", op: "eq", value: status });
    if (query) filter.push({ field: "label", op: "contains", value: query });
    const page = await listAll<CardImport>(sdk, "card-import", { ...(filter.length > 0 ? { filter } : {}), max: shown });
    if (page.truncated && import.meta.env.DEV) console.warn("[admin] card imports list truncated", { shown, status, searching: query !== "" });
    return { items: [...page.items].reverse(), truncated: page.truncated };
  }, [sdk, status, query, version]);
  const { state, reload } = useLoad(load, "card imports");
  const names = new Map(programs.map((p) => [p.id, programLabel(p)]));

  const relink = async (item: CardImport) => {
    setActionError(null);
    try {
      setLink(await sdk.commands.cardImportLink({ cardImportId: item.id }));
      reload();
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] card import link failed", protocolCode(cause));
      setActionError(cause);
    }
  };

  const remove = async (item: CardImport) => {
    const ok = await confirm({ title: t("delete.title"), message: t("delete.body"), confirmLabel: t("action.delete"), danger: true });
    if (!ok) return;
    setActionError(null);
    try {
      await sdk.entities.delete("card-import", item.id);
      reload();
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] card import delete failed", protocolCode(cause));
      setActionError(cause);
    }
  };

  return (
    <section aria-label={t("list.title")}>
      <Stack gap={3}>
        <h2>{t("list.title")}</h2>
        <Stack direction="row" gap={3} wrap>
          <Field label={t("list.status")}>
            {(control) => (
              <select {...control} className="ncf-input" value={status} onChange={(event) => setStatus(event.target.value as CardImportStatus | "")}>
                <option value="">{t("list.all")}</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {t(`status.${s}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("list.search")}>
            {(control) => <input {...control} className="ncf-input" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />}
          </Field>
        </Stack>
        {actionError ? <ErrorNotice error={actionError} /> : null}
        {state.status === "loading" ? <Spinner /> : null}
        {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
        {state.status === "ready" && state.data.items.length === 0 ? <p className="ncf-muted">{t("list.empty")}</p> : null}
        {state.status === "ready" && state.data.items.length > 0 ? (
          <div className="ncf-card-imports__scroll">
            <table className="ncf-table" aria-label={t("list.table")}>
              <thead>
                <tr>
                  <th scope="col">{t("list.label")}</th>
                  <th scope="col">{t("list.program")}</th>
                  <th scope="col">{t("list.amount")}</th>
                  <th scope="col">{t("list.status")}</th>
                  <th scope="col">{t("list.expires")}</th>
                  <th scope="col" />
                </tr>
              </thead>
              <tbody>
                {state.data.items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.label ?? <span className="ncf-muted">{t("list.noLabel")}</span>}</td>
                    <td>{names.get(item.programId) ?? item.programId}</td>
                    <td>{item.amount}</td>
                    <td>{t(`status.${item.status}`)}</td>
                    <td>{item.status === "claimed" ? "" : formatDate(item.expiresAt)}</td>
                    <td>
                      <Stack direction="row" gap={1} wrap>
                        {item.status === "claimed" ? null : (
                          <Button variant="secondary" onClick={() => void relink(item)}>
                            {t("action.link")}
                          </Button>
                        )}
                        <Button variant="ghost" onClick={() => void remove(item)}>
                          {t("action.delete")}
                        </Button>
                      </Stack>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {state.status === "ready" && state.data.truncated ? <p className="ncf-muted">{t("list.truncated")}</p> : null}
      </Stack>
      {link ? <LinkDialog link={link} onClose={() => setLink(null)} /> : null}
      {dialog}
    </section>
  );
}
