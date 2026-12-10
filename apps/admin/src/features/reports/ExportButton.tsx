// "Export rows (CSV)" of the report builder: counts the rows, warns about the row limit, saves the file.
import { Button, Stack, useFormatters, useLocale, useT } from "@nextcupfree/ui";
import { useState } from "react";
import { useMeta } from "../../app/meta-context.tsx";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { saveTextFile } from "../../shared/download.ts";
import { protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { exportFeature, hasFeature } from "../../shared/plan.ts";
import type { QueryFilter } from "../../shared/types.ts";
import { reportsMessages } from "./messages.ts";
import { PlanLink } from "../../shared/PlanLock.tsx";

/** `limits.queryMaxRows` when `/meta` has not answered (the protocol default). */
const defaultMaxRows = 10000;
const bom = "﻿";

export type ExportButtonProps = { dataset: string; filters: readonly QueryFilter[]; timeZone: string; disabled?: boolean };

/** `YYYY-MM-DD` of now in the time zone. */
function localDate(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function ExportButton({ dataset, filters, timeZone, disabled = false }: ExportButtonProps) {
  const t = useT(reportsMessages);
  const { locale } = useLocale();
  const { formatNumber } = useFormatters();
  const sdk = useSdk();
  const { meta } = useMeta();
  const { business } = useSignedIn();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [refused, setRefused] = useState(false);
  const allowed = hasFeature(business, exportFeature);
  const maxRows = meta?.limits?.queryMaxRows ?? defaultMaxRows;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const scope = { dataset, ...(filters.length > 0 ? { filters: [...filters] } : {}), timeZone };
      const counted = await sdk.reports.query({ ...scope, measures: ["count"] });
      const count = counted.rows[0]?.[0];
      if (typeof count === "number" && count > maxRows) {
        const ok = await confirm({
          title: t("export.cutTitle"),
          message: t("export.cutText", { limit: formatNumber(maxRows), count: formatNumber(count) }),
          confirmLabel: t("export.confirm"),
        });
        if (!ok) return;
      }
      // Spreadsheets split columns on "," only in English; in ru, kk, uz and de the comma is the decimal separator, so ";".
      const text = await sdk.reports.exportCsv({ ...scope, delimiter: locale === "en" ? "," : ";" });
      // Response.text() drops the BOM; Excel needs it to read UTF-8.
      saveTextFile(`nextcupfree-${dataset}-${localDate(timeZone)}.csv`, text.startsWith(bom) ? text : bom + text, "text/csv;charset=utf-8");
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] report export failed", errorCode(cause));
      if (protocolCode(cause) === "FEATURE_NOT_IN_PLAN") setRefused(true);
      else setError(cause);
    } finally {
      setBusy(false);
    }
  };

  const locked = !allowed || refused;
  return (
    <Stack gap={2}>
      <div>
        <Button variant="secondary" loading={busy} disabled={disabled || locked} onClick={() => void run()}>
          {locked ? `${t("export.button")} 🔒` : t("export.button")}
        </Button>
      </div>
      <p className="ncf-muted">
        {locked ? (
          <>
            {t("export.locked")} <PlanLink />
          </>
        ) : (
          t("export.hint")
        )}
      </p>
      {error !== null ? <ErrorNotice error={error} onRetry={() => void run()} /> : null}
      {dialog}
    </Stack>
  );
}
