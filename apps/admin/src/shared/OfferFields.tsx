import { Field, Notice, NumberField, Stack, useFormatters, useT } from "@nextcupfree/ui";
import { useCounterLabel } from "./counter-label.ts";
import { offerMessages } from "./offer-messages.ts";
import { offerAmountRange, offerErrors, offerLastDay, validDaysRange, type OfferField, type OfferForm, type OfferProgram } from "./offer-terms.ts";
import { useNow } from "./useNow.ts";

export type OfferFieldsProps = {
  value: OfferForm;
  onChange: (value: OfferForm) => void;
  program: OfferProgram;
  /** A field the server refused on the last save. */
  refused?: OfferField | undefined;
  disabled?: boolean;
};

/** The bonus of a Personal offer: its counter (when there is a choice), size and days, with the line the server adds to the text. */
export function OfferFields({ value, onChange, program, refused, disabled = false }: OfferFieldsProps) {
  const t = useT(offerMessages);
  const counterLabel = useCounterLabel();
  const { formatDate } = useFormatters();
  const now = useNow(60_000);
  const errors = offerErrors(value, program);
  const failed = (field: OfferField) => errors[field] === true || refused === field;
  const counters = Object.keys(program.counters);
  const range = offerAmountRange(program, value.counter);
  const set = (patch: Partial<OfferForm>) => onChange({ ...value, ...patch });
  return (
    <Stack gap={2}>
      {counters.length > 1 || failed("counter") ? (
        <Field label={t("offer.counter")} error={failed("counter") ? t("offer.counterInvalid") : undefined}>
          {(control) => (
            <select {...control} className="ncf-input" value={failed("counter") ? "" : value.counter} disabled={disabled} onChange={(e) => set({ counter: e.target.value })}>
              {failed("counter") ? <option value="" /> : null}
              {counters.map((c) => (
                <option key={c} value={c}>
                  {counterLabel(c)}
                </option>
              ))}
            </select>
          )}
        </Field>
      ) : null}
      {range.max < range.min ? <Notice tone="warning">{t("offer.noRoom")}</Notice> : null}
      <NumberField
        label={t("offer.amount")}
        hint={t("offer.amountHint")}
        value={value.amount}
        onChange={(amount) => set({ amount })}
        disabled={disabled}
        error={failed("amount") && range.max >= range.min ? t("offer.amountRange", range) : undefined}
      />
      <NumberField
        label={t("offer.days")}
        hint={t("offer.daysHint")}
        value={value.validDays}
        onChange={(validDays) => set({ validDays })}
        disabled={disabled}
        error={failed("validDays") ? t("offer.range", validDaysRange) : undefined}
      />
      {value.amount !== undefined && value.validDays !== undefined && !errors.amount && !errors.validDays ? (
        <p className="ncf-muted">
          {t("offer.preview")} <q>{t("offer.line", { amount: value.amount, date: formatDate(offerLastDay(now, value.validDays), "dayMonth") })}</q>
        </p>
      ) : null}
    </Stack>
  );
}
