// `/reports/builder` and `/reports/builder/:reportId` (Owner, plan feature `reports.builder`):
// build a report, preview it and keep it as a Saved report.
import { Button, Notice, Spinner, Stack, useT } from "@nextcupfree/ui";
import { useCallback, useId, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { listAll } from "../../shared/entities.ts";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { hasFeature, reportsBuilder } from "../../shared/plan.ts";
import type { Location } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { BuilderForm } from "./BuilderForm.tsx";
import { ExportButton } from "./ExportButton.tsx";
import { conditionAtFilter, emptyForm, fromDefinition, toDefinition, validate, type BuilderForm as Form } from "./builder-model.ts";
import { reportsMessages } from "./messages.ts";
import { loadNames, type Names } from "./names.ts";
import { ReportBody, ReportCard } from "./ReportCard.tsx";
import { runReport, type ReportOutcome } from "./run-report.ts";
import { createSavedReport, isBroken, loadSavedReport, updateSavedReport, type SavedEntry } from "./saved-reports.ts";
import { reportTimeZone } from "./time-zone.ts";
import "./reports.css";
import { PlanLink } from "../../shared/PlanLock.tsx";

/** Id of the report while it is only in the builder. */
const draftId = "builder";

export function ReportBuilderPage() {
  const t = useT(reportsMessages);
  const { reportId } = useParams();
  const { business } = useSignedIn();
  if (!hasFeature(business, reportsBuilder)) {
    return (
      <Stack gap={3}>
        <Link to="/reports">{t("builder.back")}</Link>
        <h1>{reportId ? t("builder.editTitle") : t("builder.newTitle")}</h1>
        <p>🔒 {t("builder.locked")}</p>
        <p className="ncf-muted">
          {t("builder.lockedText")} <PlanLink />
        </p>
      </Stack>
    );
  }
  // A new key per report: the loaded data and the form never outlive the route.
  return <BuilderLoader key={reportId ?? "new"} reportId={reportId} />;
}

type Loaded = { timeZone: string; names: Names; saved: { entry: SavedEntry; owner: unknown } | undefined };

function BuilderLoader({ reportId }: { reportId: string | undefined }) {
  const t = useT(reportsMessages);
  const sdk = useSdk();
  const load = useCallback(async (): Promise<Loaded> => {
    const [locations, saved] = await Promise.all([
      listAll<Location>(sdk, "location").then((r) => r.items),
      reportId ? loadSavedReport(sdk, reportId) : Promise.resolve(undefined),
    ]);
    const names = await loadNames(sdk, ["location", "register", "staff", "program"], { location: locations });
    return { timeZone: reportTimeZone(locations), names, saved };
  }, [sdk, reportId]);
  const { state, reload } = useLoad(load, "report builder");
  const heading = reportId ? t("builder.editTitle") : t("builder.newTitle");

  let body;
  if (state.status === "loading") body = <Spinner />;
  else if (state.status === "error") body = <ErrorNotice error={state.error} onRetry={reload} />;
  else {
    const { saved, timeZone, names } = state.data;
    const form = saved && !isBroken(saved.entry) ? fromDefinition(saved.entry.definition) : undefined;
    if (saved && !form) {
      body = (
        <Stack gap={3}>
          <Notice tone="warning">{t("builder.readOnly")}</Notice>
          {!isBroken(saved.entry) ? <ReportCard definition={saved.entry.definition} timeZone={timeZone} features={[reportsBuilder]} names={names} /> : null}
        </Stack>
      );
    } else {
      body = <Builder reportId={reportId} initial={form ?? emptyForm()} previous={saved?.owner} timeZone={timeZone} names={names} />;
    }
  }
  return (
    <Stack gap={3}>
      <Link to="/reports">{t("builder.back")}</Link>
      <h1>{heading}</h1>
      {body}
    </Stack>
  );
}

type BuilderProps = { reportId: string | undefined; initial: Form; previous: unknown; timeZone: string; names: Names };

/** Form parts named by `details.field` of a refused query. */
const partOfQueryField: Record<string, string> = { dataset: "dataset", timeGrain: "grain", "filters.0": "period" };

function Builder({ reportId, initial, previous, timeZone, names }: BuilderProps) {
  const t = useT(reportsMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const keys = useIdempotencyKeys();
  const previewId = useId();
  const [form, setForm] = useState(initial);
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ status: "idle" } | { status: "loading" } | { status: "ready"; outcome: ReportOutcome; form: Form } | { status: "error"; error: unknown }>({
    status: "idle",
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);

  const errors = validate(form);
  const shownErrors = tried ? errors : {};
  // Checks that matter for running the query; the title is only needed to save.
  const runnable = Object.keys(errors).every((k) => k === "title");

  const change = (next: Form) => {
    setForm(next);
    setRefused({});
    setSaveError(null);
  };

  /** The form part a refused query names, with its message. */
  const refusalOf = (error: unknown): Record<string, string> | undefined => {
    if (protocolCode(error) !== "VALIDATION_FAILED") return undefined;
    const field = detailString(error, "field");
    const condition = conditionAtFilter(form, field);
    if (condition !== undefined) return { [`conditions.${condition}`]: t("builder.refusedCondition") };
    const part = field === undefined ? undefined : (partOfQueryField[field] ?? (field.startsWith("measures") ? "measure" : field.startsWith("dimensions") ? "breakdown" : undefined));
    return part ? { [part]: t("builder.refused") } : undefined;
  };

  const show = async () => {
    setTried(true);
    if (!runnable) return;
    const shown = form;
    setPreview({ status: "loading" });
    try {
      const outcome = await runReport(sdk, toDefinition(shown, draftId), { timeZone, features: [reportsBuilder] });
      setPreview({ status: "ready", outcome, form: shown });
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[admin] report builder preview failed", errorCode(error));
      const refusal = refusalOf(error);
      if (refusal) {
        setRefused(refusal);
        setPreview({ status: "idle" });
      } else setPreview({ status: "error", error });
    }
  };

  const save = async () => {
    setTried(true);
    if (Object.keys(errors).length > 0) return;
    const definition = toDefinition(form, reportId ?? draftId);
    const key = keys.keyFor({ reportId, title: form.title.trim(), definition });
    setSaving(true);
    setSaveError(null);
    try {
      if (reportId) await updateSavedReport(sdk, reportId, previous, form.title, definition, key);
      else await createSavedReport(sdk, form.title, definition, key);
      keys.settle();
      void navigate("/reports");
    } catch (error) {
      keys.settle(error);
      if (import.meta.env.DEV) console.warn("[admin] report builder save failed", errorCode(error));
      const refusal = refusalOf(error);
      if (refusal) setRefused(refusal);
      else setSaveError(error);
    } finally {
      setSaving(false);
    }
  };

  const tooLarge = saveError !== null && protocolCode(saveError) === "QUOTA_EXCEEDED";
  return (
    <Stack gap={3}>
      <form className="ncf-builder" onSubmit={(event) => {
          event.preventDefault();
          void save();
        }} noValidate aria-label={reportId ? t("builder.editTitle") : t("builder.newTitle")}>
        <Stack gap={3}>
          <BuilderForm form={form} onChange={change} errors={shownErrors} refused={refused} names={names} />
          {tried && Object.keys(errors).length > 0 ? <Notice tone="warning">{t("builder.invalid")}</Notice> : null}
          {tooLarge ? <Notice tone="warning">{t("builder.tooLarge")}</Notice> : null}
          {saveError !== null && !tooLarge ? <ErrorNotice error={saveError} onRetry={() => void save()} /> : null}
          <Stack direction="row" gap={2} wrap>
            <Button variant="secondary" loading={preview.status === "loading"} onClick={() => void show()}>
              {t("builder.show")}
            </Button>
            <Button type="submit" loading={saving}>
              {t("builder.save")}
            </Button>
          </Stack>
        </Stack>
      </form>
      <ExportButton dataset={form.dataset} filters={toDefinition(form, draftId).query.filters ?? []} timeZone={timeZone} disabled={!runnable} />
      <section className="ncf-report ncf-builder__preview" aria-labelledby={previewId}>
        <h2 id={previewId}>{t("builder.preview")}</h2>
        {preview.status === "idle" ? <p className="ncf-muted">{t("builder.previewHint")}</p> : null}
        {preview.status === "loading" ? <Spinner /> : null}
        {preview.status === "error" ? <ErrorNotice error={preview.error} onRetry={() => void show()} /> : null}
        {preview.status === "ready" && preview.outcome.state === "ready" ? (
          <ReportBody definition={toDefinition(preview.form, draftId)} data={preview.outcome.data} timeZone={timeZone} names={names} />
        ) : null}
      </section>
    </Stack>
  );
}
