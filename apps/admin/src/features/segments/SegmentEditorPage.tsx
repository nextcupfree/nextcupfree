import { Button, Notice, NumberField, Spinner, Stack, TextField, useT } from "@nextcupfree/ui";
import { useCallback, useId, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { broadcastSegments, hasFeature } from "../../shared/plan.ts";
import type { Segment } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { PlanLink } from "../../shared/PlanLock.tsx";
import { segmentsMessages } from "./messages.ts";
import { defaultDays, fromQuery, maxDays, presets, toQuery, type Preset } from "./presets.ts";
import { SegmentRule } from "./SegmentRule.tsx";
import "./segments.css";

type Loaded = { segmentId: string | undefined; segment: Segment | undefined };

/** Navigation state after creating a Segment: the new page shows "Saved.". */
type EditorNavigationState = { saved?: boolean } | null;

/** `/segments/new` and `/segments/:segmentId` (Owner). */
export function SegmentEditorPage() {
  const { segmentId } = useParams();
  const sdk = useSdk();
  const load = useCallback(async (): Promise<Loaded> => {
    const segment = segmentId ? ((await sdk.entities.get("segment", segmentId)) as Segment) : undefined;
    return { segmentId, segment };
  }, [sdk, segmentId]);
  const { state, reload } = useLoad(load, "segment");
  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  // useLoad keeps the previous data while it reloads: wait for the data of this route.
  if (state.data.segmentId !== segmentId) return <Spinner />;
  return <SegmentEditor key={segmentId ?? "new"} segment={state.data.segment} />;
}

function SegmentEditor({ segment }: { segment: Segment | undefined }) {
  const t = useT(segmentsMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const navigationState = useLocation().state as EditorNavigationState;
  const { business } = useSignedIn();
  const { confirm, dialog } = useConfirm();
  const radioName = useId();
  const initial = segment ? fromQuery(segment.query) : { preset: "all" as Preset, days: undefined };
  const custom = initial === "custom";
  const [current, setCurrent] = useState(segment);
  const [name, setName] = useState(segment?.name ?? "");
  const [preset, setPreset] = useState<Preset>(custom ? "all" : initial.preset);
  const [days, setDays] = useState<number | undefined>(custom ? defaultDays : (initial.days ?? defaultDays));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(() => segment !== undefined && navigationState?.saved === true);
  const [tried, setTried] = useState(false);

  const paid = hasFeature(business, broadcastSegments);
  const nameError = name.trim() === "" ? t("editor.nameRequired") : undefined;
  const daysError = preset !== "all" && (days === undefined || !Number.isInteger(days) || days < 1 || days > maxDays) ? t("editor.daysInvalid") : undefined;
  const invalid = nameError !== undefined || (!custom && daysError !== undefined);

  const run = async <T,>(label: string, call: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      return await call();
    } catch (cause) {
      if (import.meta.env.DEV) console.warn(`[admin] segment ${label} failed`, errorCode(cause));
      setError(cause);
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (invalid) return;
    const query = toQuery(preset, days ?? defaultDays);
    if (!current) {
      const created = await run("save", () => sdk.entities.create("segment", { name: name.trim(), query }));
      if (created) void navigate(`/segments/${encodeURIComponent(created.id)}`, { replace: true, state: { saved: true } satisfies EditorNavigationState });
      return;
    }
    const patch = custom ? { name: name.trim() } : { name: name.trim(), query };
    const updated = await run("save", () => sdk.entities.update("segment", current.id, patch));
    if (!updated) return;
    setCurrent(updated as Segment);
    setSaved(true);
  };

  const remove = async () => {
    if (!current) return;
    const ok = await confirm({ title: t("editor.deleteTitle"), message: t("editor.deleteText"), confirmLabel: t("editor.delete"), danger: true });
    if (!ok) return;
    if ((await run("delete", () => sdk.entities.delete("segment", current.id).then(() => true))) === true) void navigate("/segments");
  };

  const inUse = protocolCode(error) === "VALIDATION_FAILED" && detailString(error, "field") === "id";
  const lock = (p: Preset) => (!paid && p !== "all" ? " 🔒" : "");
  const title = current ? t("editor.editTitle") : t("editor.newTitle");
  return (
    <Stack gap={3}>
      <Link to="/segments">{t("editor.back")}</Link>
      <h1>{title}</h1>
      <form className="ncf-segment-editor" onSubmit={(event) => void save(event)} noValidate aria-label={title}>
        <Stack gap={3}>
          <TextField label={t("editor.name")} value={name} onChange={setName} maxLength={120} error={tried ? nameError : undefined} />
          {custom && current ? (
            <Notice tone="info">
              {t("editor.custom")} (<SegmentRule query={current.query} />)
            </Notice>
          ) : (
            <fieldset className="ncf-scope">
              <legend className="ncf-field__label">{t("editor.who")}</legend>
              {presets.map((p) => (
                <label key={p} className="ncf-scope__option">
                  <input type="radio" name={radioName} checked={preset === p} onChange={() => setPreset(p)} />
                  {t(`preset.${p}`)}
                  {lock(p)}
                </label>
              ))}
            </fieldset>
          )}
          {!custom && preset !== "all" ? (
            <NumberField label={t("editor.days")} value={days} onChange={setDays} integer hint={t("editor.daysHint")} error={tried ? daysError : undefined} />
          ) : null}
          {!custom && preset !== "all" && !paid ? (
            <Notice tone="warning">
              {t("editor.lockedNotice")} <PlanLink />
            </Notice>
          ) : null}
          <p className="ncf-muted">{t("editor.readyOnly")}</p>
          {inUse ? <Notice tone="warning">{t("editor.inUse")}</Notice> : error ? <ErrorNotice error={error} /> : null}
          {saved ? <Notice tone="success">{t("editor.saved")}</Notice> : null}
          <Stack direction="row" gap={2} wrap>
            <Button type="submit" loading={busy}>
              {t("editor.save")}
            </Button>
            {current ? (
              <Button variant="ghost" disabled={busy} onClick={() => void remove()}>
                {t("editor.delete")}
              </Button>
            ) : null}
          </Stack>
        </Stack>
      </form>
      {dialog}
    </Stack>
  );
}
