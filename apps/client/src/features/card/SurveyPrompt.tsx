import { Button, Stack, useT } from "@nextcupfree/ui";
import { useEffect, useId, useRef, useState, type FormEvent, type Ref } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { describeError, errorCode } from "../../shared/errors.ts";
import type { GuestSurvey, SurveyQuestion } from "../../shared/types.ts";
import { cardMessages } from "./messages.ts";
import { answersOf, canLeave, charCount, endsSurvey, maxTextChars, missingQuestionOf, ratings, surveyMessages, toggled, type Draft, type Drafts } from "./survey.ts";

type Phase = { status: "answering" } | { status: "sending" } | { status: "sent" } | { status: "failed"; error: unknown };

export type SurveyPromptProps = {
  customerId: string;
  survey: GuestSurvey;
  /** Formatted units of the Survey reward («2 отметки»), when the survey has one. */
  rewardUnits: string | undefined;
  onClose: () => void;
};

/**
 * The Survey as a modal dialog: one question per step, then the answers go to the server with one
 * Idempotency-Key per attempt (a retry of the same answers after an unknown outcome reuses it).
 */
export function SurveyPrompt({ customerId, survey, rewardUnits, onClose }: SurveyPromptProps) {
  const t = useT(surveyMessages);
  const tc = useT(cardMessages);
  const sdk = useSdk();
  const { refresh } = useCardsActions();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  const thanksRef = useRef<HTMLDivElement>(null);
  const pendingKey = useRef<{ intent: string; key: string } | null>(null);
  const [step, setStep] = useState(0);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [blocked, setBlocked] = useState(false);
  const [phase, setPhase] = useState<Phase>({ status: "answering" });
  const { questions } = survey;
  const question = questions[step];
  const last = step === questions.length - 1;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }, []);

  // Each new question (and the first one) takes the focus, so it is read out.
  useEffect(() => {
    stepRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (phase.status === "sent") thanksRef.current?.focus();
  }, [phase.status]);

  if (!question) return null;

  const draft = drafts[question.id];
  const setDraft = (value: Draft) => setDrafts((prev) => ({ ...prev, [question.id]: value }));

  const send = async () => {
    const input = { surveyId: survey.id, answers: answersOf(questions, drafts) };
    const intent = JSON.stringify(input);
    if (pendingKey.current?.intent !== intent) pendingKey.current = { intent, key: crypto.randomUUID() };
    setPhase({ status: "sending" });
    try {
      await sdk.guest.answerSurvey(customerId, input, { idempotencyKey: pendingKey.current.key });
      pendingKey.current = null;
      setPhase({ status: "sent" });
      void refresh();
    } catch (error) {
      if (!describeError(error).retryable) pendingKey.current = null;
      if (endsSurvey(error)) {
        onClose();
        void refresh();
        return;
      }
      const missing = missingQuestionOf(error);
      const missingStep = missing === undefined ? -1 : questions.findIndex((q) => q.id === missing);
      if (missingStep >= 0) {
        setPhase({ status: "answering" });
        setBlocked(true);
        setStep(missingStep);
        return;
      }
      if (import.meta.env.DEV) console.warn("[client/survey] send failed", errorCode(error));
      setPhase({ status: "failed", error });
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (phase.status === "sending") return;
    if (!canLeave(question, draft)) {
      setBlocked(true);
      return;
    }
    setBlocked(false);
    if (last) void send();
    else setStep(step + 1);
  };

  const back = () => {
    setBlocked(false);
    setStep(step - 1);
  };

  return (
    <dialog
      ref={dialogRef}
      className="ncf-survey"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <Stack gap={3}>
        <div className="ncf-survey__head">
          <h2 id={titleId}>{survey.title}</h2>
          <button type="button" className="ncf-review__close" aria-label={t("survey.close")} onClick={onClose}>
            ×
          </button>
        </div>
        {rewardUnits ? <p className="ncf-survey__reward">{tc("survey.reward", { units: rewardUnits })}</p> : null}
        {phase.status === "sent" ? (
          <>
            <div ref={thanksRef} role="status" tabIndex={-1}>
              <p className="ncf-survey__thanks">{t("survey.thanks")}</p>
              <p className="ncf-muted">{t("survey.thanksNote")}</p>
            </div>
            <Button onClick={onClose}>
              {t("survey.done")}
            </Button>
          </>
        ) : (
          <form onSubmit={submit} noValidate>
            <Stack gap={3}>
              <QuestionStep
                key={question.id}
                ref={stepRef}
                question={question}
                progress={t("survey.progress", { n: step + 1, total: questions.length })}
                draft={draft}
                onChange={setDraft}
              />
              {blocked && !canLeave(question, draft) ? (
                <p className="ncf-survey__required" role="alert">
                  {t("survey.required")}
                </p>
              ) : null}
              {phase.status === "failed" ? <ErrorNotice error={phase.error} onRetry={() => void send()} /> : null}
              <div className="ncf-survey__actions">
                {step > 0 ? (
                  <Button variant="secondary" onClick={back} disabled={phase.status === "sending"}>
                    {t("survey.back")}
                  </Button>
                ) : null}
                <Button type="submit" disabled={phase.status === "sending"}>
                  {last ? (phase.status === "sending" ? t("survey.sending") : t("survey.send")) : t("survey.next")}
                </Button>
              </div>
            </Stack>
          </form>
        )}
      </Stack>
    </dialog>
  );
}

type QuestionStepProps = {
  ref: Ref<HTMLDivElement>;
  question: SurveyQuestion;
  progress: string;
  draft: Draft | undefined;
  onChange: (draft: Draft) => void;
};

/** One question: rating buttons, radios, checkboxes or a text area, labelled by the question text. */
function QuestionStep({ ref, question, progress, draft, onChange }: QuestionStepProps) {
  const t = useT(surveyMessages);
  const textId = useId();
  const controlId = useId();
  const label = (
    <>
      {question.text}
      {question.required ? null : <span className="ncf-muted"> {t("survey.optional")}</span>}
    </>
  );
  return (
    <div ref={ref} role="group" aria-labelledby={textId} tabIndex={-1} className="ncf-survey__step">
      <p className="ncf-muted ncf-survey__progress">{progress}</p>
      {question.kind === "text" ? (
        <>
          <label id={textId} htmlFor={controlId} className="ncf-survey__question">
            {label}
          </label>
          <textarea
            id={controlId}
            className="ncf-feedback__text"
            rows={4}
            maxLength={maxTextChars}
            value={typeof draft === "string" ? draft : ""}
            onChange={(event) => onChange(event.target.value)}
          />
          <p className="ncf-muted ncf-feedback__counter">{t("survey.counter", { count: charCount(typeof draft === "string" ? draft : "") })}</p>
        </>
      ) : (
        <>
          <p id={textId} className="ncf-survey__question">
            {label}
          </p>
          {question.kind === "rating" ? (
            <div className="ncf-survey__ratings">
              {ratings.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="ncf-survey__rating"
                  aria-pressed={draft === n}
                  aria-label={t("survey.star", { n })}
                  onClick={() => onChange(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          ) : (
            <div className="ncf-survey__options">
              {(question.options ?? []).map((option, index) => (
                <label key={index} className="ncf-survey__option">
                  {question.kind === "single" ? (
                    <input type="radio" name={controlId} checked={draft === index} onChange={() => onChange(index)} />
                  ) : (
                    <input
                      type="checkbox"
                      checked={Array.isArray(draft) && draft.includes(index)}
                      onChange={() => onChange(toggled(draft, index))}
                    />
                  )}
                  <span>{option}</span>
                </label>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
