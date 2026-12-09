// "Saved reports" on the Statistics page: one card per Saved report with Edit and Delete.
// The section loads on its own, so a failed list never hides the other Statistics cards.
import { Button, Card, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback, useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { reportsBuilder } from "../../shared/plan.ts";
import type { Location } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { reportsMessages } from "./messages.ts";
import { loadNames, nameKindsOf, type Names } from "./names.ts";
import { ReportCard } from "./ReportCard.tsx";
import { deleteSavedReport, isBroken, loadSavedReports, type SavedEntry } from "./saved-reports.ts";

export type SavedReportsProps = {
  timeZone: string;
  features: readonly string[];
  /** Names the page has already loaded; kinds it lacks are loaded here. */
  names: Names;
  locations: readonly Location[];
};

export function SavedReports({ timeZone, features, names, locations }: SavedReportsProps) {
  const t = useT(reportsMessages);
  const sdk = useSdk();
  const headingId = useId();
  const { confirm, dialog } = useConfirm();
  const keys = useIdempotencyKeys();
  const builder = features.includes(reportsBuilder);
  const load = useCallback(async () => {
    // Saved reports need the builder feature; locked cards run nothing and need no names.
    const entries = (await loadSavedReports(sdk)).map((e) => (isBroken(e) ? e : { ...e, definition: { ...e.definition, requiresFeature: reportsBuilder } }));
    const missing = builder ? nameKindsOf(entries.flatMap((e) => (isBroken(e) ? [] : [e.definition.view.x]))).filter((k) => !(k in names)) : [];
    const extra = missing.length > 0 ? await loadNames(sdk, missing, { location: locations }) : {};
    return { entries, names: { ...names, ...extra } };
  }, [sdk, builder, names, locations]);
  const { state, reload, setData } = useLoad(load, "saved reports");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ cause: unknown; entry: SavedEntry } | null>(null);

  const remove = async (entry: SavedEntry, ask = true) => {
    const title = entry.title ?? t("reports.untitled");
    if (ask && !(await confirm({ title: t("reports.deleteTitle"), message: t("reports.deleteText", { title }), confirmLabel: t("reports.delete"), danger: true }))) return;
    setBusy(entry.id);
    setError(null);
    try {
      await deleteSavedReport(sdk, entry.id, keys.keyFor({ delete: entry.id }));
      keys.settle();
      setData((data) => ({ ...data, entries: data.entries.filter((e) => e.id !== entry.id) }));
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
        {state.status === "loading" ? <Spinner /> : null}
        {state.status === "error" ? <ErrorNotice error={state.error} onRetry={reload} /> : null}
        {state.status === "ready" && state.data.entries.length === 0 ? <p className="ncf-muted">{t("reports.savedEmpty")}</p> : null}
        <div className="ncf-reports">
          {(state.status === "ready" ? state.data.entries : []).map((entry) =>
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
                names={state.status === "ready" ? state.data.names : names}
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
