import { Button, Field, Notice, Spinner, Stack, Switch, TextField, useFormatters, useT, type Translate } from "@nextcupfree/ui";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession, useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { detailNumber, detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { useIdempotencyKeys } from "../../shared/idempotency.ts";
import { broadcastScheduled, broadcastSegments, broadcastsFeature, hasFeature, surveysFeature } from "../../shared/plan.ts";
import { OfferFields } from "../../shared/OfferFields.tsx";
import { newOffer, offerErrors, offerField, toOffer, type OfferField, type OfferForm } from "../../shared/offer-terms.ts";
import { PlanLink, PlanLock } from "../../shared/PlanLock.tsx";
import { programLabel } from "../../shared/programs.ts";
import type { Broadcast, ProgramEntity, Segment, Survey } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { broadcastsMessages } from "./messages.ts";
import { StatusBadge } from "./StatusBadge.tsx";
import "./broadcasts.css";

const titleMax = 64;
const bodyMax = 240;
/** Select value of "All customers": the filterless Segment, made on save when there is none. */
const allValue = "all";

type Loaded = { broadcastId: string | undefined; broadcast: Broadcast | undefined; segments: Segment[]; surveys: Survey[]; programs: ProgramEntity[] };

/** Navigation state after creating a draft: the new page shows "Saved.". */
type EditorNavigationState = { saved?: boolean } | null;

/** `/broadcasts/new` and `/broadcasts/:broadcastId` (Owner): a draft is edited, other statuses are shown. */
export function BroadcastEditorPage() {
  const { broadcastId } = useParams();
  const sdk = useSdk();
  const { business } = useSignedIn();
  // Survey invitations need the plan feature surveys: without it no survey is offered (or asked for).
  const withSurveys = hasFeature(business, surveysFeature);
  const load = useCallback(async (): Promise<Loaded> => {
    const [broadcast, segments, surveys, programs] = await Promise.all([
      broadcastId ? sdk.entities.get("broadcast", broadcastId).then((b) => b as Broadcast) : Promise.resolve(undefined),
      listAll<Segment>(sdk, "segment"),
      withSurveys ? listAll<Survey>(sdk, "survey").then((r) => r.items) : Promise.resolve([]),
      listAll<ProgramEntity>(sdk, "program"),
    ]);
    return { broadcastId, broadcast, segments: segments.items, surveys, programs: programs.items };
  }, [sdk, broadcastId, withSurveys]);
  const { state, reload } = useLoad(load, "broadcast");
  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  // useLoad keeps the previous data while it reloads: wait for the data of this route.
  if (state.data.broadcastId !== broadcastId) return <Spinner />;
  return <BroadcastEditor key={broadcastId ?? "new"} broadcast={state.data.broadcast} segments={state.data.segments} surveys={state.data.surveys} programs={state.data.programs} />;
}

const filtered = (s: Segment) => (s.query.filters ?? []).length > 0;

/** `datetime-local` value in the browser's time zone ↔ protocol timestamp (UTC). */
function toLocalInput(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function isLink(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

type Form = { title: string; body: string; url: string; imageUrl: string; segment: string; sendAt: string; surveyId: string; offer: BroadcastOfferForm | null };
/** A Personal offer in the form: its Program and terms. */
type BroadcastOfferForm = OfferForm & { programId: string };

function formOf(b: Broadcast | undefined, all: Segment | undefined): Form {
  const segment = b ? (all && b.segmentId === all.id ? allValue : b.segmentId) : allValue;
  return { title: b?.title ?? "", body: b?.body ?? "", url: b?.url ?? "", imageUrl: b?.imageUrl ?? "", segment, sendAt: toLocalInput(b?.scheduledAt), surveyId: b?.surveyId ?? "", offer: b?.offer ? offerFormOf(b.offer.programId, b.offer) : null };
}

/** Always the same key order: the form is compared as JSON. */
function offerFormOf(programId: string, { counter, amount, validDays }: OfferForm): BroadcastOfferForm {
  return { programId, counter, amount, validDays };
}

/** A new broadcast opened from a survey (`?survey=<id>`): a Survey invitation with its title and a short text. */
function invitationOf(form: Form, survey: Survey | undefined, body: string): Form {
  return survey ? { ...form, surveyId: survey.id, title: survey.title.slice(0, titleMax), body } : form;
}

function BroadcastEditor({ broadcast, segments, surveys, programs }: Omit<Loaded, "broadcastId">) {
  const t = useT(broadcastsMessages);
  const sdk = useSdk();
  const navigate = useNavigate();
  const navigationState = useLocation().state as EditorNavigationState;
  const { business } = useSignedIn();
  const { refresh } = useSession();
  const { confirm, dialog } = useConfirm();
  const keys = useIdempotencyKeys();
  const [all, setAll] = useState(() => segments.find((s) => !filtered(s)));
  const [current, setCurrent] = useState(broadcast);
  const [searchParams] = useSearchParams();
  // Active surveys can be invited to; the draft's own survey stays listed even if it is no longer active.
  const offered = surveys.filter((s) => s.status === "active" || s.id === broadcast?.surveyId);
  // A bonus goes to an active Program; the draft's own one stays listed even if it was turned off.
  const offerable = programs.filter((p) => p.active || p.id === broadcast?.offer?.programId);
  const [form, setForm] = useState<Form>(() => {
    const base = formOf(broadcast, all);
    if (broadcast) return base;
    const asked = searchParams.get("survey");
    return invitationOf(base, offered.find((s) => s.id === asked && s.status === "active"), t("editor.surveyBody"));
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ cause: unknown; retry?: () => void } | null>(null);
  const [notice, setNotice] = useState<ReactNode>(() => (broadcast !== undefined && navigationState?.saved === true ? t("editor.saved") : null));
  const [tried, setTried] = useState(false);

  // Without broadcasts a draft is still saved, but not sent.
  const locked = !hasFeature(business, broadcastsFeature);
  const paidSegments = hasFeature(business, broadcastSegments);
  const paidSchedule = hasFeature(business, broadcastScheduled);
  const edit = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setNotice(null);
  };

  const errors = {
    title: form.title.trim() === "" ? t("editor.titleRequired") : undefined,
    body: form.body.trim() === "" ? t("editor.bodyRequired") : undefined,
    url: form.url !== "" && !isLink(form.url) ? t("editor.urlInvalid") : undefined,
    imageUrl: form.imageUrl !== "" && !isLink(form.imageUrl) ? t("editor.urlInvalid") : undefined,
  };
  const offerProgram = programs.find((p) => p.id === form.offer?.programId);
  const offerInvalid = form.offer !== null && (!offerProgram || Object.keys(offerErrors(form.offer, offerProgram)).length > 0);
  const invalid = Object.values(errors).some(Boolean) || offerInvalid;
  const dirty = JSON.stringify(form) !== JSON.stringify(formOf(current, all));

  const run = async <T,>(label: string, call: () => Promise<T>, retry?: () => void): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      return await call();
    } catch (cause) {
      if (import.meta.env.DEV) console.warn(`[admin] broadcast ${label} failed`, errorCode(cause));
      setError(retry ? { cause, retry } : { cause });
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  /**
   * The id of the chosen Segment and the filterless Segment after the choice: "All customers"
   * makes the filterless Segment once. The caller rebuilds the form with that Segment, because
   * the `all` state of this render is stale until the next one.
   */
  const chooseSegment = async (): Promise<{ id: string; all: Segment | undefined }> => {
    if (form.segment !== allValue) return { id: form.segment, all };
    if (all) return { id: all.id, all };
    const made = (await sdk.entities.create("segment", { name: t("editor.segmentAll"), query: { dataset: "customers" } })) as Segment;
    setAll(made);
    return { id: made.id, all: made };
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (invalid) return;
    const fields = {
      title: form.title.trim(),
      body: form.body.trim(),
      ...(form.url ? { url: form.url } : {}),
      ...(form.imageUrl ? { imageUrl: form.imageUrl } : {}),
    };
    const survey = form.surveyId ? { surveyId: form.surveyId } : {};
    const terms = form.offer ? toOffer(form.offer) : undefined;
    const offer = form.offer && terms ? { offer: { programId: form.offer.programId, ...terms } } : {};
    const at = paidSchedule ? fromLocalInput(form.sendAt) : undefined;
    if (!current) {
      const created = await run("save", async () => sdk.entities.create("broadcast", { ...fields, ...survey, ...offer, segmentId: (await chooseSegment()).id, ...(at ? { scheduledAt: at } : {}) }));
      if (created) void navigate(`/broadcasts/${encodeURIComponent(created.id)}`, { replace: true, state: { saved: true } satisfies EditorNavigationState });
      return;
    }
    const schedule = at ? { scheduledAt: at } : current.scheduledAt ? { scheduledAt: null } : {};
    let nextAll = all;
    const updated = await run("save", async () => {
      const chosen = await chooseSegment();
      nextAll = chosen.all;
      const surveyPatch = form.surveyId ? survey : current.surveyId ? { surveyId: null } : {};
      const offerPatch = form.offer ? offer : current.offer ? { offer: null } : {};
      // An emptied link or image field removes what the saved draft had.
      const removed = { ...(!form.url && current.url ? { url: null } : {}), ...(!form.imageUrl && current.imageUrl ? { imageUrl: null } : {}) };
      return sdk.entities.update("broadcast", current.id, { ...fields, ...removed, ...surveyPatch, ...offerPatch, segmentId: chosen.id, ...schedule });
    });
    if (!updated) return;
    const next = updated as Broadcast;
    setCurrent(next);
    setForm(formOf(next, nextAll));
    setNotice(t("editor.saved"));
  };

  const sendNow = async () => {
    if (!current) return;
    const input = { broadcastId: current.id };
    const result = await run(
      "send",
      async () => {
        try {
          const out = await sdk.commands.broadcastSend(input, { idempotencyKey: keys.keyFor(input) });
          keys.settle();
          return out;
        } catch (cause) {
          keys.settle(cause);
          // The plan lost broadcasts (e.g. the Trial ended): reload it so the page shows the lock.
          if (protocolCode(cause) === "FEATURE_NOT_IN_PLAN" && detailString(cause, "feature") === broadcastsFeature) void refresh();
          throw cause;
        }
      },
      () => void sendNow(),
    );
    if (!result) return;
    setCurrent(result.broadcast);
    setNotice(t("send.queued", { count: result.broadcast.recipients ?? 0 }));
  };

  const send = async () => {
    const ok = await confirm({ title: t("send.title"), message: t("send.text"), confirmLabel: t("editor.send") });
    if (ok) await sendNow();
  };

  const cancel = async () => {
    if (!current) return;
    const ok = await confirm({ title: t("cancel.title"), message: t("cancel.text"), confirmLabel: t("editor.cancel"), danger: true });
    if (!ok) return;
    const updated = await run("cancel", () => sdk.entities.update("broadcast", current.id, { status: "cancelled" }));
    if (updated) setCurrent(updated as Broadcast);
  };

  const remove = async () => {
    if (!current) return;
    const ok = await confirm({ title: t("delete.title"), message: t("delete.text"), confirmLabel: t("editor.delete"), danger: true });
    if (!ok) return;
    if ((await run("delete", () => sdk.entities.delete("broadcast", current.id).then(() => true))) === true) void navigate("/broadcasts");
  };

  const refusedOffer: OfferField | undefined = error && protocolCode(error.cause) === "VALIDATION_FAILED" ? offerField(detailString(error.cause, "field") ?? "", "offer") : undefined;
  const refusal = error ? describeRefusal(error.cause, t) : undefined;
  const errorView = refusal ? <Notice tone="warning">{refusal}</Notice> : error ? <ErrorNotice error={error.cause} {...(error.retry ? { onRetry: error.retry } : {})} /> : null;
  const heading = current ? t("editor.editTitle") : t("editor.newTitle");

  if (current && current.status !== "draft") {
    return (
      <Stack gap={3}>
        <Link to="/broadcasts">{t("editor.back")}</Link>
        <h1>{heading}</h1>
        <BroadcastView broadcast={current} />
        {notice ? <Notice tone="success">{notice}</Notice> : null}
        {errorView}
        {current.status === "queued" ? (
          <Stack direction="row" gap={2} wrap>
            <Button variant="ghost" disabled={busy} onClick={() => void cancel()}>
              {t("editor.cancel")}
            </Button>
          </Stack>
        ) : null}
        {dialog}
      </Stack>
    );
  }

  const rest = segments.filter((s) => s.id !== all?.id);
  return (
    <Stack gap={3}>
      <Link to="/broadcasts">{t("editor.back")}</Link>
      <h1>{heading}</h1>
      <form className="ncf-broadcast-editor" onSubmit={(event) => void save(event)} noValidate aria-label={heading}>
        <Stack gap={3}>
          <TextField
            label={t("editor.title")}
            value={form.title}
            onChange={(title) => edit({ title })}
            maxLength={titleMax}
            hint={`${form.title.length}/${titleMax}`}
            error={tried ? errors.title : undefined}
          />
          <Field label={t("editor.body")} hint={`${form.body.length}/${bodyMax}`} error={tried ? errors.body : undefined}>
            {(control) => <textarea {...control} className="ncf-input" rows={4} maxLength={bodyMax} value={form.body} onChange={(e) => edit({ body: e.target.value })} />}
          </Field>
          <TextField label={t("editor.url")} type="url" value={form.url} onChange={(url) => edit({ url })} hint={t("editor.urlHint")} error={tried ? errors.url : undefined} />
          <TextField
            label={t("editor.imageUrl")}
            type="url"
            value={form.imageUrl}
            onChange={(imageUrl) => edit({ imageUrl })}
            hint={t("editor.imageHint")}
            error={tried ? errors.imageUrl : undefined}
          />
          <Field label={t("editor.segment")} hint={t("editor.segmentHint")}>
            {(control) => (
              <select {...control} className="ncf-input" value={form.segment} onChange={(e) => edit({ segment: e.target.value })}>
                <option value={allValue}>{t("editor.segmentAll")}</option>
                {rest.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {!paidSegments && filtered(s) ? " 🔒" : ""}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {offered.length > 0 ? (
            <Field label={t("editor.survey")} hint={t("editor.surveyHint")}>
              {(control) => (
                <select {...control} className="ncf-input" value={form.surveyId} onChange={(e) => edit({ surveyId: e.target.value })}>
                  <option value="">{t("editor.noSurvey")}</option>
                  {offered.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ) : null}
          {offerable[0] ? (
            <Switch
              label={t("editor.offer")}
              hint={t("editor.offerHint")}
              checked={form.offer !== null}
              onChange={(on) => edit({ offer: on && offerable[0] ? offerFormOf(offerable[0].id, newOffer(offerable[0])) : null })}
            />
          ) : null}
          {form.offer && offerable.length > 1 ? (
            <Field label={t("editor.offerProgram")}>
              {(control) => (
                <select
                  {...control}
                  className="ncf-input"
                  value={form.offer?.programId}
                  onChange={(e) => {
                    const next = offerable.find((p) => p.id === e.target.value);
                    if (next && form.offer) edit({ offer: offerFormOf(next.id, { ...form.offer, counter: newOffer(next).counter }) });
                  }}
                >
                  {offerable.map((p) => (
                    <option key={p.id} value={p.id}>
                      {programLabel(p)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ) : null}
          {form.offer && offerProgram ? (
            <OfferFields value={form.offer} onChange={(next) => edit({ offer: offerFormOf(offerProgram.id, next) })} program={offerProgram} refused={refusedOffer} />
          ) : null}
          <Field label={paidSchedule ? t("editor.sendAt") : `${t("editor.sendAt")} 🔒`} hint={
              paidSchedule ? (
                t("editor.sendAtHint")
              ) : (
                <>
                  {t("editor.sendAtLocked")} <PlanLink />
                </>
              )
            }
          >
            {(control) => (
              <input {...control} type="datetime-local" className="ncf-input" disabled={!paidSchedule} value={form.sendAt} onChange={(e) => edit({ sendAt: e.target.value })} />
            )}
          </Field>
          {tried && invalid ? <Notice tone="warning">{t("editor.invalid")}</Notice> : null}
          {locked ? <PlanLock>{t("broadcasts.locked")}</PlanLock> : null}
          {errorView}
          {notice ? <Notice tone="success">{notice}</Notice> : null}
          {current && dirty ? <p className="ncf-muted">{t("editor.unsaved")}</p> : null}
          <Stack direction="row" gap={2} wrap>
            <Button type="submit" variant={current ? "secondary" : "primary"} loading={busy}>
              {t("editor.save")}
            </Button>
            {current ? (
              <Button disabled={busy || dirty || locked} onClick={() => void send()}>
                {locked ? `${t("editor.send")} 🔒` : t("editor.send")}
              </Button>
            ) : null}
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

/** A refusal of broadcast.send the Owner can act on, or undefined for a generic error. */
function describeRefusal(cause: unknown, t: Translate<(typeof broadcastsMessages)["ru"]>): string | undefined {
  const code = protocolCode(cause);
  if (code === "FEATURE_NOT_IN_PLAN") {
    const feature = detailString(cause, "feature");
    if (feature === broadcastsFeature) return t("refused.broadcasts");
    if (feature === broadcastSegments) return t("refused.segments");
    if (feature === broadcastScheduled) return t("refused.scheduled");
    if (feature === surveysFeature) return t("refused.surveys");
  }
  if (code === "QUOTA_EXCEEDED") {
    const count = detailNumber(cause, "limit") ?? 0;
    const quota = detailString(cause, "quota");
    if (quota === "broadcasts.perCustomerPerYear") return t("refused.quotaYear", { count });
    if (quota === "broadcasts.perCustomerPerWeek") return t("refused.quotaWeek", { count });
  }
  if (code === "VALIDATION_FAILED" && detailString(cause, "field") === "segmentId") return t("refused.empty");
  if (code === "VALIDATION_FAILED" && detailString(cause, "field") === "surveyId") return t("refused.surveyNotActive");
  if (code === "VALIDATION_FAILED" && detailString(cause, "field") === "offer.programId") return t("refused.offerProgram");
  if (code === "VALIDATION_FAILED" && detailString(cause, "field")?.startsWith("offer.")) return t("refused.offer");
  return undefined;
}

/** A queued, sending, sent or cancelled broadcast. */
function BroadcastView({ broadcast: b }: { broadcast: Broadcast }) {
  const t = useT(broadcastsMessages);
  const { formatDate } = useFormatters();
  return (
    <Stack gap={2}>
      <Stack direction="row" gap={2} wrap align="center">
        <StatusBadge status={b.status} />
        {b.recipients !== undefined ? <span>{t("broadcasts.delivered", { delivered: b.delivered ?? 0, recipients: b.recipients })}</span> : null}
        {b.scheduledAt ? <span className="ncf-muted">{t("broadcasts.scheduled", { date: formatDate(b.scheduledAt) })}</span> : null}
      </Stack>
      <strong>{b.title}</strong>
      <p className="ncf-broadcast-view__body">{b.body}</p>
      {b.offer ? <p>🎁 {t("broadcasts.offer", { amount: b.offer.amount, count: b.offer.validDays })}</p> : null}
      {b.url ? <p className="ncf-muted">{b.url}</p> : null}
      {b.imageUrl ? <p className="ncf-muted">{b.imageUrl}</p> : null}
    </Stack>
  );
}
