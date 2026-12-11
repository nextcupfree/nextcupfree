import type { ProgramLike } from "@nextcupfree/mechanics";
import { Field, NumberField, Stack, Switch, useT } from "@nextcupfree/ui";
import { programsMessages } from "./messages.ts";
import { cheapestReward, referralErrors, referralRanges, type ReferralField, type ReferralForm, type ReferralNumber } from "./referral.ts";
import { useCounterLabel } from "../../shared/counter-label.ts";

export type ReferralSectionProps = {
  value: ReferralForm;
  onChange: (value: ReferralForm) => void;
  /** The program as it will be saved: its counters, welcome and rewards. */
  program: ProgramLike;
  /** A field the server refused on the last save. */
  refused?: ReferralField | undefined;
  /** The plan has no Referrals: the settings are shown but not edited. */
  locked?: boolean;
};

/** Referrals of a program: a switch, the counter, both bonuses and the referrer's cap. */
export function ReferralSection({ value, onChange, program, refused, locked = false }: ReferralSectionProps) {
  const t = useT(programsMessages);
  const counterLabel = useCounterLabel();
  const errors = referralErrors(value, program);
  const counters = Object.keys(program.counters);
  const counter = counters.includes(value.counter) ? value.counter : (counters[0] ?? "");
  const set = (patch: Partial<ReferralForm>) => onChange({ ...value, ...patch });

  const error = (field: ReferralNumber) => {
    const failed = errors[field] ?? (refused === field ? (field === "friendBonus" ? "welcome" : "range") : undefined);
    if (failed === "range") return t("form.range", referralRanges[field]);
    if (failed !== "welcome") return undefined;
    const cost = cheapestReward(program, counter);
    return cost === undefined ? t("referral.welcomeRefused") : t("referral.welcome", { cost });
  };
  const number = (field: ReferralNumber, hint?: string) => (
    <NumberField label={t(`referral.${field}`)} hint={hint} value={value[field]} onChange={(next) => set({ [field]: next })} disabled={locked} error={error(field)} />
  );

  return (
    <fieldset className="ncf-program-section">
      <legend>{t("referral.title")}</legend>
      <Stack gap={3}>
        <p className="ncf-program-section__hint">{t("referral.hint")}</p>
        <Switch label={t("referral.on")} checked={value.on} disabled={locked} onChange={(on) => set({ on })} />
        {value.on ? (
          <>
            <Field label={t("referral.counter")} error={refused === "counter" ? t("referral.counterInvalid") : undefined}>
              {(control) => (
                <select {...control} className="ncf-input" value={counter} disabled={locked} onChange={(event) => set({ counter: event.target.value })}>
                  {counters.map((id) => (
                    <option key={id} value={id}>
                      {counterLabel(id)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {number("referrerBonus")}
            {number("friendBonus", t("referral.friendBonusHint"))}
            {number("maxPer30Days", t("referral.maxPer30DaysHint"))}
          </>
        ) : null}
      </Stack>
    </fieldset>
  );
}
