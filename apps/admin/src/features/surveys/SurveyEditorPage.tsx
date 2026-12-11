import { Button, Field, Notice, NumberField, Spinner, Stack, Switch, TextField, useT } from "@nextcupfree/ui";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession, useSignedIn } from "../../app/session.tsx";
import { useConfirm } from "../../shared/ConfirmDialog.tsx";
import { listAll } from "../../shared/entities.ts";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { hasFeature, surveysFeature } from "../../shared/plan.ts";
import { PlanLock } from "../../shared/PlanLock.tsx";
import { programLabel } from "../../shared/programs.ts";
import type { ProgramEntity, Survey } from "../../shared/types.ts";
import { useLoad } from "../../shared/useLoad.ts";
import { surveysMessages } from "./messages.ts";
import {
  checkForm,
  countersOf,
  formOf,
  hasOptions,
  isValid,
  maxAmount,
  maxOptions,
  maxQuestions,
  minOptions,
  newQuestion,
  optionMax,
  questionKinds,
  questionMax,
  questionsInput,
  rewardInput,
  targetOf,
  titleMax,
  withKind,
  type FieldTarget,
  type QuestionForm,
  type SurveyForm,
} from "./survey-form.ts";
import { SurveyStatusBadge } from "./SurveyStatusBadge.tsx";
import { useCounterLabel } from "../../shared/counter-label.ts";
import "./surveys.css";

type Loaded = { surveyId: string | undefined; survey: Survey | undefined; programs: ProgramEntity[] };

/** Navigation state after creating a draft: the new page shows "Saved.". */
type EditorNavigationState = { saved?: boolean } | null;

/** `/surveys/new` and `/surveys/:surveyId` (Owner): a draft is edited; an active or closed survey is shown locked. */
export function SurveyEditorPage() {
  const { surveyId } = useParams();
  const sdk = useSdk();
  const load = useCallback(async (): Promise<Loaded> => {
    const [survey, programs] = await Promise.all([
      surveyId ? sdk.entities.get("survey", surveyId).then((s) => s as Survey) : Promise.resolve(undefined),
      listAll<ProgramEntity>(sdk, "program"),
    ]);
    // A reward goes to an active program; the survey's own program stays listed to show it.
    const usable = programs.items.filter((p) => p.active || p.id === survey?.reward?.programId);
    return { surveyId, survey, programs: usable };
  }, [sdk, surveyId]);
  const { state, reload } = useLoad(load, "survey");
  if (state.status === "loading") return <Spinner />;
  if (state.status === "error") return <ErrorNotice error={state.error} onRetry={reload} />;
  if (state.data.surveyId !== surveyId) return <Spinner />;
  return <SurveyEditor key={surveyId ?? "new"} survey={state.data.survey} programs={state.data.programs} />;
}

type Refusal = { target: FieldTarget; reason: string | undefined; code: string | undefined };

function SurveyEditor({ survey, programs }: { survey: Survey | undefined; programs: ProgramEntity[] }) {
  const t = useT(surveysMessages);
  const counterLabel = useCounterLabel();
  const sdk = useSdk();
  const navigate = useNavigate();
  const navigationState = useLocation().state as EditorNavigationState;
  const { business } = useSignedIn();
  const { refresh } = useSession();
  const { confirm, dialog } = useConfirm();
  const [current, setCurrent] = useState(survey);
  const [form, setForm] = useState<SurveyForm>(() => formOf(survey, programs));
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<{ cause: unknown; refusal: Refusal } | null>(null);
  const [notice, setNotice] = useState<ReactNode>(() => (survey !== undefined && navigationState?.saved === true ? t("editor.saved") : null));

  const locked = !hasFeature(business, surveysFeature);
  const draft = current === undefined || current.status === "draft";
  const errors = checkForm(form);
  const dirty = JSON.stringify(form) !== JSON.stringify(formOf(current, programs));
  const program = programs.find((p) => p.id === form.programId);
  const counters = countersOf(program);

  const edit = (patch: Partial<SurveyForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setNotice(null);
    setError(null);
  };
  const editQuestion = (index: number, update: (q: QuestionForm) => QuestionForm) =>
    edit({ questions: form.questions.map((q, i) => (i === index ? update(q) : q)) });

  const run = async <T,>(label: string, call: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      return await call();
    } catch (cause) {
      if (import.meta.env.DEV) console.warn(`[admin] survey ${label} failed`, errorCode(cause));
      const code = protocolCode(cause);
      // The plan lost surveys (e.g. the Trial ended): reload it so the page shows the lock.
      if (code === "FEATURE_NOT_IN_PLAN") void refresh();
      setError({ cause, refusal: { target: targetOf(detailString(cause, "field")), reason: detailString(cause, "reason"), code } });
      return undefined;
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft) {
      if (!current) return;
      const updated = await run("save", () => sdk.entities.update("survey", current.id, { showAfterAccrual: form.showAfterAccrual }));
      if (!updated) return;
      setCurrent(updated as Survey);
      setForm(formOf(updated as Survey, programs));
      setNotice(t("editor.saved"));
      return;
    }
    setTried(true);
    if (!isValid(errors)) return;
    const fields = { title: form.title.trim(), questions: questionsInput(form), showAfterAccrual: form.showAfterAccrual };
    const reward = rewardInput(form);
    if (!current) {
      const created = await run("save", () => sdk.entities.create("survey", { ...fields, ...(reward ? { reward } : {}) }));
      if (created) void navigate(`/surveys/${encodeURIComponent(created.id)}`, { replace: true, state: { saved: true } satisfies EditorNavigationState });
      return;
    }
    const updated = await run("save", () => sdk.entities.update("survey", current.id, { ...fields, reward: reward ?? null }));
    if (!updated) return;
    setCurrent(updated as Survey);
    setForm(formOf(updated as Survey, programs));
    setNotice(t("editor.saved"));
  };

  const setStatus = async (status: "active" | "closed") => {
    if (!current) return;
    const updated = await run(status === "active" ? "start" : "close", () => sdk.entities.update("survey", current.id, { status }));
    if (!updated) return;
    setCurrent(updated as Survey);
    setForm(formOf(updated as Survey, programs));
  };

  const start = async () => {
    if (await confirm({ title: t("start.title"), message: t("start.text"), confirmLabel: t("start.confirm") })) await setStatus("active");
  };
  const close = async () => {
    if (await confirm({ title: t("close.title"), message: t("close.text"), confirmLabel: t("editor.close"), danger: true })) await setStatus("closed");
  };
  const remove = async () => {
    if (!current) return;
    if (!(await confirm({ title: t("delete.title"), message: t("delete.text"), confirmLabel: t("editor.delete"), danger: true }))) return;
    if ((await run("delete", () => sdk.entities.delete("survey", current.id).then(() => true))) === true) void navigate("/surveys");
  };

  const refusal = error?.refusal;
  const refusalText = (() => {
    if (!refusal) return undefined;
    if (refusal.code === "FEATURE_NOT_IN_PLAN") return t("refused.plan");
    if (refusal.reason === "anotherActive") return t("refused.anotherActive");
    if (refusal.reason === "notDraft") return t("refused.notDraft");
    if (refusal.code === "VALIDATION_FAILED" && refusal.target.kind === "other" && current?.status === "active") return t("refused.active");
    if (refusal.code === "VALIDATION_FAILED" && refusal.reason === undefined && refusal.target.kind !== "other") return t("editor.invalid");
    return undefined;
  })();
  const fieldError = (target: FieldTarget): string | undefined => {
    if (!refusal || refusal.code !== "VALIDATION_FAILED" || refusal.reason !== undefined) return undefined;
    const r = refusal.target;
    if (r.kind === "title" && target.kind === "title") return t("editor.titleRequired");
    if (r.kind === "question" && target.kind === "question" && r.index === target.index && r.part === target.part) {
      return r.part === "options" ? t("editor.optionsInvalid") : t("editor.invalid");
    }
    if (r.kind === "reward" && target.kind === "reward" && r.part === target.part) {
      return { programId: t("editor.programInvalid"), counter: t("editor.counterInvalid"), amount: t("editor.amountInvalid") }[r.part];
    }
    return undefined;
  };
  const errorView = refusalText ? <Notice tone="warning">{refusalText}</Notice> : error ? <ErrorNotice error={error.cause} /> : null;
  const heading = current ? t("editor.editTitle") : t("editor.newTitle");
  const shown = (e: string | undefined) => (tried ? e : undefined);

  return (
    <Stack gap={3}>
      <Link to="/surveys">{t("editor.back")}</Link>
      <Stack direction="row" gap={2} align="center" wrap>
        <h1>{heading}</h1>
        {current ? <SurveyStatusBadge status={current.status} /> : null}
      </Stack>
      {current && current.status !== "draft" ? (
        <Stack direction="row" gap={3} wrap>
          <Link to={`/surveys/${encodeURIComponent(current.id)}/results`}>{t("editor.results")}</Link>
          {current.status === "active" ? <Link to={`/broadcasts/new?survey=${encodeURIComponent(current.id)}`}>{t("editor.invite")}</Link> : null}
        </Stack>
      ) : null}
      <form className="ncf-survey-editor" onSubmit={(event) => void save(event)} noValidate aria-label={heading}>
        <Stack gap={3}>
          {!draft ? <p className="ncf-muted">{t("editor.locked")}</p> : null}
          <TextField
            label={t("editor.title")}
            value={form.title}
            onChange={(title) => edit({ title })}
            maxLength={titleMax}
            disabled={!draft}
            hint={`${form.title.length}/${titleMax}`}
            error={shown(errors.title ? t("editor.titleRequired") : undefined) ?? fieldError({ kind: "title" })}
          />
          {form.questions.map((q, index) => (
            <QuestionFields
              key={q.id}
              question={q}
              index={index}
              disabled={!draft}
              removable={draft && form.questions.length > 1}
              textError={shown(errors.questions[index]?.text ? t("editor.questionRequired") : undefined) ?? fieldError({ kind: "question", index, part: "text" })}
              optionsError={
                shown(
                  errors.questions[index]?.options === "required"
                    ? t("editor.optionsRequired")
                    : errors.questions[index]?.options === "invalid"
                      ? t("editor.optionsInvalid")
                      : undefined,
                ) ?? fieldError({ kind: "question", index, part: "options" })
              }
              onChange={(update) => editQuestion(index, update)}
              onRemove={() => edit({ questions: form.questions.filter((_, i) => i !== index) })}
            />
          ))}
          {draft ? (
            <Stack gap={1}>
              <div>
                <Button variant="secondary" disabled={form.questions.length >= maxQuestions} onClick={() => edit({ questions: [...form.questions, newQuestion(form.questions)] })}>
                  {t("editor.addQuestion")}
                </Button>
              </div>
              <p className="ncf-muted">{t("editor.questionsHint")}</p>
            </Stack>
          ) : null}
          <Switch
            label={t("editor.showAfterAccrual")}
            hint={t("editor.showAfterAccrualHint")}
            checked={form.showAfterAccrual}
            disabled={current?.status === "closed"}
            onChange={(showAfterAccrual) => edit({ showAfterAccrual })}
          />
          <Switch label={t("editor.reward")} hint={t("editor.rewardHint")} checked={form.reward} disabled={!draft} onChange={(reward) => edit({ reward })} />
          {form.reward ? (
            programs.length === 0 ? (
              <p className="ncf-muted">{t("editor.noPrograms")}</p>
            ) : (
              <Stack gap={3}>
                <Field label={t("editor.program")} error={fieldError({ kind: "reward", part: "programId" })}>
                  {(control) => (
                    <select
                      {...control}
                      className="ncf-input"
                      disabled={!draft}
                      value={form.programId}
                      onChange={(e) => edit({ programId: e.target.value, counter: countersOf(programs.find((p) => p.id === e.target.value))[0] ?? "" })}
                    >
                      {programs.map((p) => (
                        <option key={p.id} value={p.id}>
                          {programLabel(p)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                {counters.length > 1 ? (
                  <Field label={t("editor.counter")} error={fieldError({ kind: "reward", part: "counter" })}>
                    {(control) => (
                      <select {...control} className="ncf-input" disabled={!draft} value={form.counter} onChange={(e) => edit({ counter: e.target.value })}>
                        {counters.map((c) => (
                          <option key={c} value={c}>
                            {counterLabel(c)}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                ) : null}
                <NumberField
                  label={t("editor.amount")}
                  value={form.amount}
                  onChange={(amount) => edit({ amount })}
                  disabled={!draft}
                  hint={`1–${maxAmount}`}
                  error={shown(errors.amount ? t("editor.amountInvalid") : undefined) ?? fieldError({ kind: "reward", part: "amount" })}
                />
              </Stack>
            )
          ) : null}
          {tried && !isValid(errors) ? <Notice tone="warning">{t("editor.invalid")}</Notice> : null}
          {locked ? <PlanLock>{t("surveys.locked")}</PlanLock> : null}
          {errorView}
          {notice ? <Notice tone="success">{notice}</Notice> : null}
          {current && dirty ? <p className="ncf-muted">{t("editor.unsaved")}</p> : null}
          <Stack direction="row" gap={2} wrap>
            {current?.status !== "closed" ? (
              <Button type="submit" variant={current ? "secondary" : "primary"} loading={busy}>
                {draft ? t("editor.save") : t("editor.saveActive")}
              </Button>
            ) : null}
            {current?.status === "draft" ? (
              <Button disabled={busy || dirty || locked} onClick={() => void start()}>
                {locked ? `${t("editor.start")} 🔒` : t("editor.start")}
              </Button>
            ) : null}
            {current?.status === "active" ? (
              <Button variant="secondary" disabled={busy} onClick={() => void close()}>
                {t("editor.close")}
              </Button>
            ) : null}
            {current && current.status !== "active" ? (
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

type QuestionFieldsProps = {
  question: QuestionForm;
  index: number;
  disabled: boolean;
  removable: boolean;
  textError: string | undefined;
  optionsError: string | undefined;
  onChange: (update: (q: QuestionForm) => QuestionForm) => void;
  onRemove: () => void;
};

/** One question: text, answer type, options of a choice question, required switch. */
function QuestionFields({ question: q, index, disabled, removable, textError, optionsError, onChange, onRemove }: QuestionFieldsProps) {
  const t = useT(surveysMessages);
  const n = index + 1;
  const setOption = (i: number, value: string) => onChange((cur) => ({ ...cur, options: cur.options.map((o, j) => (j === i ? value : o)) }));
  return (
    <fieldset className="ncf-survey-question">
      <legend>{t("editor.question", { n })}</legend>
      <Stack gap={3}>
        <TextField
          label={t("editor.questionText")}
          value={q.text}
          onChange={(text) => onChange((cur) => ({ ...cur, text }))}
          maxLength={questionMax}
          disabled={disabled}
          hint={`${q.text.length}/${questionMax}`}
          error={textError}
        />
        <Field label={t("editor.kind")}>
          {(control) => (
            <select {...control} className="ncf-input" disabled={disabled} value={q.kind} onChange={(e) => onChange((cur) => withKind(cur, e.target.value as QuestionForm["kind"]))}>
              {questionKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`kind.${kind}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {hasOptions(q.kind) ? (
          <Stack gap={2}>
            {q.options.map((option, i) => (
              <div className="ncf-survey-option" key={i}>
                <TextField label={t("editor.option", { n: i + 1 })} value={option} onChange={(value) => setOption(i, value)} maxLength={optionMax} disabled={disabled} />
                {!disabled && q.options.length > minOptions ? (
                  <Button variant="ghost" onClick={() => onChange((cur) => ({ ...cur, options: cur.options.filter((_, j) => j !== i) }))}>
                    {t("editor.removeOption", { n: i + 1 })}
                  </Button>
                ) : null}
              </div>
            ))}
            {optionsError ? (
              <p className="ncf-field__error" role="alert">
                {optionsError}
              </p>
            ) : null}
            {!disabled ? (
              <div>
                <Button variant="secondary" disabled={q.options.length >= maxOptions} onClick={() => onChange((cur) => ({ ...cur, options: [...cur.options, ""] }))}>
                  {t("editor.addOption")}
                </Button>
              </div>
            ) : null}
          </Stack>
        ) : null}
        <Switch label={t("editor.required")} checked={q.required} disabled={disabled} onChange={(required) => onChange((cur) => ({ ...cur, required }))} />
        {removable ? (
          <div>
            <Button variant="ghost" onClick={onRemove}>
              {t("editor.removeQuestion", { n })}
            </Button>
          </div>
        ) : null}
      </Stack>
    </fieldset>
  );
}
