import { Button, Field, Notice, NumberField, Stack, Switch, TextField, useT } from "@nextcupfree/ui";
import { useState, type FormEvent } from "react";
import { useSdk } from "../../app/sdk-context.tsx";
import { detailString, protocolCode } from "../../shared/error-details.ts";
import { ErrorNotice } from "../../shared/ErrorNotice.tsx";
import { errorCode } from "../../shared/errors.ts";
import { programLabel } from "../../shared/programs.ts";
import type { Partner, ProgramEntity } from "../../shared/types.ts";
import { partnersMessages } from "./messages.ts";
import { useCounterLabel } from "../../shared/counter-label.ts";
import {
  addressMax,
  cheapestReward,
  checkOffer,
  countersOf,
  isValid,
  maxAmount,
  offerField,
  offerFormOf,
  offerInput,
  textMax,
  type OfferField,
  type OfferForm as Form,
} from "./partner-form.ts";

export type OfferFormProps = {
  partner: Partner;
  /** Programs a bonus may use: the active ones (and the one of the saved bonus). */
  programs: ProgramEntity[];
  /** The partnership as the server returned it after a save or a removal. */
  onSaved: (partner: Partner) => void;
  onCancel: () => void;
};

type Refusal = { cause: unknown; code: string | undefined; field: OfferField | undefined; reason: string | undefined };

/** My Partner offer for one partnership: text, address and an optional bonus with the first purchase. */
export function OfferForm({ partner, programs, onSaved, onCancel }: OfferFormProps) {
  const t = useT(partnersMessages);
  const counterLabel = useCounterLabel();
  const sdk = useSdk();
  const [form, setForm] = useState<Form>(() => offerFormOf(partner.myOffer, programs));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const errors = checkOffer(form, programs);
  const program = programs.find((p) => p.id === form.programId);
  const counters = countersOf(program);
  const edit = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setRefusal(null);
  };

  const send = async (myOffer: ReturnType<typeof offerInput> | null) => {
    setBusy(true);
    setRefusal(null);
    try {
      onSaved((await sdk.entities.update("partner", partner.id, { myOffer })) as Partner);
    } catch (cause) {
      if (import.meta.env.DEV) console.warn("[admin] partner offer failed", errorCode(cause));
      setRefusal({ cause, code: protocolCode(cause), field: offerField(detailString(cause, "field")), reason: detailString(cause, "reason") });
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!isValid(errors)) return;
    void send(offerInput(form));
  };

  const tooLarge = () => {
    const cost = program ? cheapestReward(program, form.counter) : undefined;
    return cost === undefined ? t("offer.tooLargeRefused") : t("offer.tooLarge", { cost });
  };
  const refused = (field: OfferField): string | undefined => {
    if (refusal?.code !== "VALIDATION_FAILED" || refusal.field !== field) return undefined;
    if (field === "amount" && refusal.reason === "tooLarge") return tooLarge();
    return {
      text: t("offer.textInvalid"),
      address: t("offer.addressInvalid"),
      programId: t("offer.programInvalid"),
      counter: t("offer.counterInvalid"),
      amount: t("offer.amountInvalid"),
    }[field];
  };
  const shown = (e: string | undefined) => (tried ? e : undefined);
  const amountError = errors.amount === "range" ? t("offer.amountInvalid") : errors.amount === "tooLarge" ? tooLarge() : undefined;

  const refusalView = (() => {
    if (!refusal) return null;
    if (refusal.code === "NOT_FOUND") return <Notice tone="warning">{t("offer.ended")}</Notice>;
    if (refusal.code === "VALIDATION_FAILED" && refusal.field !== undefined) return <Notice tone="warning">{t("offer.invalid")}</Notice>;
    return <ErrorNotice error={refusal.cause} />;
  })();

  return (
    <form className="ncf-partner-offer-form" onSubmit={submit} noValidate aria-label={t("offer.form")}>
      <Stack gap={3}>
        <Field label={t("offer.text")} hint={`${form.text.length}/${textMax}`} error={shown(errors.text ? t("offer.textRequired") : undefined) ?? refused("text")}>
          {(control) => <textarea {...control} className="ncf-input" rows={3} maxLength={textMax} value={form.text} onChange={(e) => edit({ text: e.target.value })} />}
        </Field>
        <TextField
          label={t("offer.address")}
          hint={t("offer.addressHint")}
          value={form.address}
          onChange={(address) => edit({ address })}
          maxLength={addressMax}
          error={refused("address")}
        />
        <Switch label={t("offer.bonus")} hint={t("offer.bonusHint")} checked={form.bonus} onChange={(bonus) => edit({ bonus })} />
        {form.bonus ? (
          programs.length === 0 ? (
            <p className="ncf-muted">{t("offer.noPrograms")}</p>
          ) : (
            <Stack gap={3}>
              <Field label={t("offer.program")} error={refused("programId")}>
                {(control) => (
                  <select
                    {...control}
                    className="ncf-input"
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
                <Field label={t("offer.counter")} error={refused("counter")}>
                  {(control) => (
                    <select {...control} className="ncf-input" value={form.counter} onChange={(e) => edit({ counter: e.target.value })}>
                      {counters.map((c) => (
                        <option key={c} value={c}>
                          {counterLabel(c)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              ) : null}
              <NumberField label={t("offer.amount")} hint={`1–${maxAmount}`} value={form.amount} onChange={(amount) => edit({ amount })} error={shown(amountError) ?? refused("amount")} />
            </Stack>
          )
        ) : null}
        {tried && !isValid(errors) ? <Notice tone="warning">{t("offer.invalid")}</Notice> : null}
        {refusalView}
        <Stack direction="row" gap={2} wrap>
          <Button type="submit" loading={busy}>
            {t("offer.save")}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            {t("offer.cancel")}
          </Button>
          {partner.myOffer ? (
            <Button variant="secondary" disabled={busy} onClick={() => void send(null)}>
              {t("offer.remove")}
            </Button>
          ) : null}
        </Stack>
      </Stack>
    </form>
  );
}
