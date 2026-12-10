import { Button, Notice, Stack, useT } from "@nextcupfree/ui";
import { ProtocolError } from "@nextcupfree/sdk";
import { useId, useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { cardMessages } from "./messages.ts";

const maxChars = 1000;
const ratings = [1, 2, 3, 4, 5] as const;

type Sent = { status: "editing" } | { status: "sending" } | { status: "sent" } | { status: "failed"; error: unknown };

const isLimit = (error: unknown) => error instanceof ProtocolError && error.code === "LIMIT_EXCEEDED";

/**
 * Private feedback to the Owner: a rating from 1 to 5 and an optional comment. It is offered whatever
 * the rating together with the public review link (review platforms forbid steering only happy guests).
 */
export function FeedbackPrompt({ customerId, onHide }: { customerId: string; onHide: () => void }) {
  const t = useT(cardMessages);
  const sdk = useSdk();
  const name = useId();
  const textId = useId();
  const [rating, setRating] = useState<number | undefined>(undefined);
  const [text, setText] = useState("");
  const [sent, setSent] = useState<Sent>({ status: "editing" });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (rating === undefined) return;
    setSent({ status: "sending" });
    const comment = text.trim();
    try {
      await sdk.guest.sendFeedback(customerId, comment === "" ? { rating } : { rating, text: comment });
      setSent({ status: "sent" });
    } catch (error) {
      if (import.meta.env.DEV && !isLimit(error)) console.warn("[client/feedback] send failed", errorCode(error));
      setSent({ status: "failed", error });
    }
  };

  if (sent.status === "sent") return <Notice tone="success">{t("feedback.thanks")}</Notice>;
  return (
    <form className="ncf-feedback" aria-label={t("feedback.label")} onSubmit={(event) => void submit(event)}>
      <Stack gap={2}>
        <div className="ncf-feedback__head">
          <fieldset className="ncf-feedback__stars">
            <legend>{t("feedback.question")}</legend>
            {ratings.map((n) => (
              <label key={n} className={`ncf-feedback__star${rating !== undefined && n <= rating ? " ncf-feedback__star--on" : ""}`}>
                <input type="radio" name={name} value={n} checked={rating === n} onChange={() => setRating(n)} aria-label={t("feedback.star", { n })} />
                <span aria-hidden="true">★</span>
              </label>
            ))}
          </fieldset>
          <button type="button" className="ncf-review__close" aria-label={t("feedback.hide")} onClick={onHide}>
            ×
          </button>
        </div>
        <label htmlFor={textId}>{t("feedback.text")}</label>
        <textarea id={textId} className="ncf-feedback__text" rows={3} maxLength={maxChars} value={text} onChange={(event) => setText(event.target.value)} />
        <p className="ncf-muted ncf-feedback__counter">{t("feedback.counter", { count: [...text].length })}</p>
        {sent.status === "failed" ? (
          isLimit(sent.error) ? <Notice tone="warning">{t("feedback.limit")}</Notice> : <ErrorNotice error={sent.error} />
        ) : null}
        <Button type="submit" disabled={rating === undefined || sent.status === "sending"}>
          {sent.status === "sending" ? t("feedback.sending") : t("feedback.send")}
        </Button>
      </Stack>
    </form>
  );
}
