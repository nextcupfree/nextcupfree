import { Button, Spinner, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCallback, useState } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { programLabel } from "../../shared/programs.ts";
import type { CodeBatch, ProgramEntity } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { bagCodesMessages } from "./messages.ts";

/** The list pages oldest first (the protocol has no sort), so past this many rows the newest stay hidden. */
const shown = 1000;

/** Code batches of the business, newest first: how many codes guests have used, and Cancel for active ones. */
export function CodeBatchList({ programs }: { programs: ProgramEntity[] }) {
  const t = useT(bagCodesMessages);
  const sdk = useSdk();
  const { formatDate } = useFormatters();
  const { confirm, dialog } = useConfirm();
  const [actionError, setActionError] = useState<unknown>(null);
  const load = useCallback(async () => {
    const page = await listAll<CodeBatch>(sdk, "code-batch", { max: shown });
    if (page.truncated && import.meta.env.DEV) console.warn("[admin] code batches list truncated", { shown });
    return [...page.items].reverse();
  }, [sdk]);
  const { state, reload } = useLoad(load, "code batches");
  const names = new Map(programs.map((p) => [p.id, programLabel(p)]));

  const cancel = async (batch: CodeBatch) => {
    const ok = await confirm({ title: t("cancel.title"), message: t("cancel.body", { count: batch.issued - batch.used }), confirmLabel: t("cancel.confirm"), danger: true });
    if (!ok) return;
    setActionError(null);
    try {
      await sdk.commands.codeBatchCancel({ codeBatchId: batch.id });
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] code batch cancel failed", protocolCode(cause));
      setActionError(cause);
    }
    reload();
  };

  return (
    <section aria-label={t("list.title")}>
      <Stack gap={3}>
        <h2>{t("list.title")}</h2>
        {actionError ? <ErrorNotice error={actionError} /> : null}
        {state.status === "loading" ? <Spinner /> : null}
        {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
        {state.status === "ready" && state.data.length === 0 ? <p className="ncf-muted">{t("list.empty")}</p> : null}
        {state.status === "ready" && state.data.length > 0 ? (
          <div style={{ overflowX: "auto" }}>
            <table className="ncf-table" aria-label={t("list.title")}>
              <thead>
                <tr>
                  <th scope="col">{t("list.created")}</th>
                  <th scope="col">{t("list.program")}</th>
                  <th scope="col">{t("list.used")}</th>
                  <th scope="col">{t("list.status")}</th>
                  <th scope="col">{t("list.expires")}</th>
                  <th scope="col" />
                </tr>
              </thead>
              <tbody>
                {state.data.map((batch) => (
                  <tr key={batch.id}>
                    <td>{formatDate(batch.createdAt)}</td>
                    <td>{names.get(batch.programId) ?? batch.programId}</td>
                    <td>{t("list.usedOf", { used: batch.used, issued: batch.issued })}</td>
                    <td>{t(`status.${batch.status}`)}</td>
                    <td>{batch.status === "active" ? formatDate(batch.expiresAt, "date") : ""}</td>
                    <td>
                      {batch.status === "active" ? (
                        <Button variant="ghost" onClick={() => void cancel(batch)}>
                          {t("list.cancel")}
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Stack>
      {dialog}
    </section>
  );
}
