// "Saved reports" on the Statistics page: one card per Saved report with Edit and Delete.
import { Button, Card, Stack, useT } from "@nextcupfree/ui";
import { useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { reportsBuilder } from "../../shared/plan.ts";
import { reportsMessages } from "./messages.ts";
import type { Names } from "./names.ts";
import { ReportCard } from "./ReportCard.tsx";
import { deleteSavedReport, isBroken, type SavedEntry } from "./saved-reports.ts";

export type SavedReportsProps = {
  entries: readonly SavedEntry[];
  timeZone: string;
  features: readonly string[];
  names: Names;
};

export function SavedReports({ entries, timeZone, features, names }: SavedReportsProps) {
  const t = useT(reportsMessages);
  const sdk = useSdk();
  const headingId = useId();
  const { confirm, dialog } = useConfirm();
  const keys = useIdempotencyKeys();
  const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ cause: unknown; entry: SavedEntry } | null>(null);
  // Saved reports need the builder feature; stable objects keep the cards from reloading.
  const locked = useMemo(() => entries.map((e) => (isBroken(e) ? e : { ...e, definition: { ...e.definition, requiresFeature: reportsBuilder } })), [entries]);
  const shown = locked.filter((e) => !deleted.has(e.id));

  const remove = async (entry: SavedEntry, ask = true) => {
    const title = entry.title ?? t("reports.untitled");
    if (ask && !(await confirm({ title: t("reports.deleteTitle"), message: t("reports.deleteText", { title }), confirmLabel: t("reports.delete"), danger: true }))) return;
    setBusy(entry.id);
    setError(null);
    try {
      await deleteSavedReport(sdk, entry.id, keys.keyFor({ delete: entry.id }));
      keys.settle();
      setDeleted((d) => new Set(d).add(entry.id));
    } catch (cause) {
      keys.settle(cause);
      if (import.meta.env.DEV) console.warn("[admin] saved report delete failed", errorCode(cause));
      setError({ cause, entry });
    } finally {
      setBusy(null);
    }
  };

  const actions = (entry: SavedEntry) => (
    <Stack direction="row" gap={2} wrap>
      {!isBroken(entry) ? <Link to={`/reports/builder/${encodeURIComponent(entry.id)}`}>{t("reports.edit")}</Link> : null}
      <Button variant="ghost" loading={busy === entry.id} onClick={() => void remove(entry)}>
        {t("reports.delete")}
      </Button>
    </Stack>
  );

  return (
    <section className="ncf-saved-reports" aria-labelledby={headingId}>
      <Stack gap={3}>
        <h2 id={headingId}>{t("reports.saved")}</h2>
        {error ? <ErrorNotice error={error.cause} onRetry={() => void remove(error.entry, false)} /> : null}
        {shown.length === 0 ? <p className="ncf-muted">{t("reports.savedEmpty")}</p> : null}
        <div className="ncf-reports">
          {shown.map((entry) =>
            isBroken(entry) ? (
              <BrokenCard key={entry.id} title={entry.title ?? t("reports.untitled")}>
                {actions(entry)}
              </BrokenCard>
            ) : (
              <ReportCard
                key={entry.id}
                definition={entry.definition}
                timeZone={timeZone}
                features={features}
                names={names}
                level={3}
                actions={actions(entry)}
              />
            ),
          )}
        </div>
      </Stack>
      {dialog}
    </section>
  );
}

function BrokenCard({ title, children }: { title: string; children: ReactNode }) {
  const t = useT(reportsMessages);
  const headingId = useId();
  return (
    <Card>
      <section className="ncf-report" aria-labelledby={headingId}>
        <h3 id={headingId}>{title}</h3>
        <p className="ncf-muted">{t("reports.savedBroken")}</p>
        {children}
      </section>
    </Card>
  );
}
