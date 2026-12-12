import { Field, NumberField, Stack, Switch, TextField, useT } from "@nextcupfree/ui";
import { useId } from "react";
import { amountRange, birthdayErrors, discountRange, percentRange, textMax, windowRange, type BirthdayErrors, type BirthdayForm, type BirthdayMode } from "./birthday.ts";
import { programsMessages } from "./messages.ts";
import { useCounterLabel } from "../../shared/counter-label.ts";

export type BirthdaySectionProps = {
  value: BirthdayForm;
  onChange: (value: BirthdayForm) => void;
  /** Counters of the program: a fixed gift goes to one of them. */
  counters: readonly string[];
  /** A field the server refused on the last save (`birthdayField`). */
  refused?: string | undefined;
  /** The plan has no birthday bonus: the settings are shown but not edited. */
  locked?: boolean;
};

const modes: readonly BirthdayMode[] = ["discount", "fixed", "percent", "text"];

/** The birthday gift of a program: the window, what the guest gets, the Owner's text, the greeting. */
export function BirthdaySection({ value, onChange, counters, refused, locked = false }: BirthdaySectionProps) {
  const t = useT(programsMessages);
  const counterLabel = useCounterLabel();
  const name = useId();
  const errors = birthdayErrors(value);
  const set = (patch: Partial<BirthdayForm>) => onChange({ ...value, ...patch });
  const failed = (field: keyof BirthdayErrors) => errors[field] !== undefined || refused === field;
  const textError =
    errors.text === "required" ? t("birthday.textRequired") : failed("text") ? t("birthday.textLong", { max: textMax }) : undefined;

  return (
    <fieldset className="ncf-program-section">
      <legend>{t("birthday.title")}</legend>
      <Stack gap={3}>
        <p className="ncf-program-section__hint">{t("birthday.hint")}</p>
        <Switch label={t("birthday.on")} checked={value.on} disabled={locked} onChange={(on) => set({ on })} />
        {value.on ? (
          <>
            <NumberField
              label={t("birthday.windowDays")}
              hint={t("birthday.windowDaysHint")}
              value={value.windowDays}
              onChange={(windowDays) => set({ windowDays })}
              disabled={locked}
              error={failed("windowDays") ? t("form.range", windowRange) : undefined}
            />
            <fieldset className="ncf-scope">
              <legend className="ncf-field__label">{t("birthday.mode")}</legend>
              {modes.map((mode) => (
                <label key={mode} className="ncf-scope__option">
                  <input type="radio" name={name} checked={value.mode === mode} disabled={locked} onChange={() => set({ mode })} />
                  {t(`birthday.mode.${mode}`)}
                </label>
              ))}
            </fieldset>
            {value.mode === "fixed" ? (
              <>
                {counters.length > 1 ? (
                  <Field label={t("birthday.counter")}>
                    {(control) => (
                      <select {...control} value={value.counter} disabled={locked} onChange={(e) => set({ counter: e.target.value })}>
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
                  label={t("birthday.amount")}
                  value={value.amount}
                  onChange={(amount) => set({ amount })}
                  disabled={locked}
                  error={failed("amount") ? t("form.range", amountRange) : undefined}
                />
              </>
            ) : null}
            {value.mode === "percent" ? (
              <NumberField
                label={t("birthday.percent")}
                value={value.percent}
                onChange={(percent) => set({ percent })}
                disabled={locked}
                error={failed("percent") ? t("form.range", percentRange) : undefined}
              />
            ) : null}
            {value.mode === "discount" ? (
              <NumberField
                label={t("birthday.discount")}
                hint={t("birthday.discountHint")}
                value={value.discountPercent}
                onChange={(discountPercent) => set({ discountPercent })}
                disabled={locked}
                error={failed("discountPercent") ? t("form.range", discountRange) : undefined}
              />
            ) : null}
            <TextField
              label={t("birthday.text")}
              hint={t("birthday.textHint")}
              value={value.text}
              onChange={(text) => set({ text })}
              disabled={locked}
              error={textError}
            />
            <Switch label={t("birthday.greeting")} hint={t("birthday.greetingHint")} checked={value.greeting} disabled={locked} onChange={(greeting) => set({ greeting })} />
            {refused === "birthday" ? <p className="ncf-field__error">{t("birthday.refused")}</p> : null}
          </>
        ) : null}
      </Stack>
    </fieldset>
  );
}
