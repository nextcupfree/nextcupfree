import { Button, Card, Field, Notice, Stack, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { useSession, useSignedIn } from "../../app/session.tsx";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { diffGuestCard, localDate, promoTextMax, readGuestCard, textLength, validateGuestCard, type GuestCardKey, type GuestCardProblem } from "./guest-card.ts";
import { businessMessages } from "./messages.ts";
import { SetupError } from "./setup-errors.tsx";
import { useAction } from "./useAction.ts";

const problemKey: Record<GuestCardProblem, "guestCard.tooLong" | "guestCard.https" | "guestCard.date" | "guestCard.past"> = {
  tooLong: "guestCard.tooLong",
  https: "guestCard.https",
  date: "guestCard.date",
  past: "guestCard.past",
};

/** Promo banner and review link of the guest card: business `public` attrs; saved attrs go into the session. */
export function GuestCardForm() {
  const t = useT(businessMessages);
  const sdk = useSdk();
  const { staff, business } = useSignedIn();
  const { signedIn } = useSession();
  const saved = readGuestCard(business.attrs);
  const [values, setValues] = useState(saved);
  const [problems, setProblems] = useState<Partial<Record<GuestCardKey, GuestCardProblem>>>({});
  const [done, setDone] = useState(false);
  const action = useAction();
  const patch = diffGuestCard(saved, values);
  const changed = Object.keys(patch).length > 0;

  const refused = protocolCode(action.error) === "VALIDATION_FAILED" ? detailString(action.error, "field")?.split(".").pop() : undefined;
  const errorOf = (key: GuestCardKey) => {
    const problem = problems[key];
    if (problem) return t(problemKey[problem]);
    return refused === key ? t("field.invalid") : undefined;
  };
  const set = (key: GuestCardKey) => (value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setDone(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setDone(false);
    const found = validateGuestCard(values, localDate(new Date()));
    setProblems(found);
    if (Object.keys(found).length > 0 || !changed) return;
    const attrs = await action.run(() => sdk.entities.patchAttrs("business", business.id, { scope: "public", patch }));
    if (!attrs) return;
    signedIn({ staff, business: { ...business, attrs } });
    setValues(readGuestCard(attrs));
    setDone(true);
  };

  const formError = action.error && !(refused && refused in values) ? action.error : null;

  return (
    <Card>
      <form onSubmit={(event) => void submit(event)} noValidate aria-label={t("guestCard.title")}>
        <Stack gap={2}>
          <h2>{t("guestCard.title")}</h2>
          <p className="ncf-muted">{t("guestCard.intro")}</p>
          <TextField
            label={t("guestCard.promoText")}
            value={values.promoText}
            onChange={set("promoText")}
            hint={`${textLength(values.promoText)}/${promoTextMax}`}
            error={errorOf("promoText")}
          />
          <TextField label={t("guestCard.promoUrl")} type="url" value={values.promoUrl} onChange={set("promoUrl")} placeholder="https://" error={errorOf("promoUrl")} />
          <Field label={t("guestCard.promoUntil")} hint={t("guestCard.promoUntilHint")} error={errorOf("promoUntil")}>
            {(control) => <input {...control} className="ncf-input" type="date" value={values.promoUntil} onChange={(event) => set("promoUntil")(event.target.value)} />}
          </Field>
          <TextField
            label={t("guestCard.reviewUrl")}
            type="url"
            value={values.reviewUrl}
            onChange={set("reviewUrl")}
            placeholder="https://"
            hint={t("guestCard.reviewUrlHint")}
            error={errorOf("reviewUrl")}
          />
          {formError && protocolCode(formError) === "QUOTA_EXCEEDED" ? (
            <Notice tone="warning">{t("guestCard.quota")}</Notice>
          ) : formError ? (
            <SetupError error={formError} />
          ) : null}
          {done ? <Notice tone="success">{t("business.saved")}</Notice> : null}
          <div>
            <Button type="submit" loading={action.busy} disabled={!changed}>
              {t("business.save")}
            </Button>
          </div>
        </Stack>
      </form>
    </Card>
  );
}
