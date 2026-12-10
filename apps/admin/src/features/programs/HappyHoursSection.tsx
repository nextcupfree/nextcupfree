import { Button, Field, NumberField, Stack, Switch, useT } from "@nextcupfree/ui";
import { programsMessages } from "./messages.ts";
import {
  addWindow,
  happyBonusRange,
  happyHoursErrors,
  maxWindows,
  midnight,
  turnHappyHours,
  weekdays,
  type HappyHoursForm,
  type HappyWindowForm,
  type WindowErrors,
} from "./happy-hours.ts";

export type HappyHoursSectionProps = {
  value: HappyHoursForm;
  onChange: (value: HappyHoursForm) => void;
  /** A field the server refused on the last save (`happyHoursField`). */
  refused?: string | undefined;
  /** The plan has no happy hours: the settings are shown but not edited. */
  locked?: boolean;
};

/** Happy hours of a program: a switch and up to 10 windows of days, local times and a bonus. */
export function HappyHoursSection({ value, onChange, refused, locked = false }: HappyHoursSectionProps) {
  const t = useT(programsMessages);
  const errors = happyHoursErrors(value);
  const setWindow = (index: number, patch: Partial<HappyWindowForm>) =>
    onChange({ ...value, windows: value.windows.map((w, i) => (i === index ? { ...w, ...patch } : w)) });
  const remove = (index: number) => onChange({ ...value, windows: value.windows.filter((_, i) => i !== index) });
  const toggleDay = (index: number, day: number) => {
    const days = value.windows[index]?.days ?? [];
    setWindow(index, { days: days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b) });
  };
  const failed = (index: number, field: keyof WindowErrors) => errors[index]?.[field] ?? (refused === `windows.${index}.${field}` ? "refused" : undefined);
  const timeError = (index: number, field: "from" | "to") => {
    const e = failed(index, field);
    if (e === undefined) return undefined;
    return e === "order" ? t("happyHours.order") : t("happyHours.timeInvalid");
  };

  return (
    <fieldset className="ncf-program-section">
      <legend>{t("happyHours.title")}</legend>
      <Stack gap={3}>
        <p className="ncf-program-section__hint">{t("happyHours.hint")}</p>
        <Switch label={t("happyHours.on")} checked={value.on} disabled={locked} onChange={(on) => onChange(turnHappyHours(value, on))} />
        {value.on ? (
          <>
            {value.windows.map((w, index) => (
              <fieldset key={index} className="ncf-happy-window" aria-label={t("happyHours.window", { n: index + 1 })}>
                <Stack gap={2}>
                  <Stack direction="row" justify="between" align="center">
                    <strong aria-hidden="true">{t("happyHours.window", { n: index + 1 })}</strong>
                    <Button variant="ghost" disabled={locked} onClick={() => remove(index)}>
                      {t("happyHours.remove", { n: index + 1 })}
                    </Button>
                  </Stack>
                  <div className="ncf-happy-window__days" role="group" aria-label={t("happyHours.days")}>
                    {weekdays.map((day) => (
                      <button
                        key={day}
                        type="button"
                        className="ncf-happy-window__day"
                        aria-pressed={w.days.includes(day)}
                        disabled={locked}
                        onClick={() => toggleDay(index, day)}
                      >
                        {t(`happyHours.day.${day}`)}
                      </button>
                    ))}
                  </div>
                  {failed(index, "days") ? <p className="ncf-field__error">{t("happyHours.daysRequired")}</p> : null}
                  <div className="ncf-happy-window__times">
                    <Field label={t("happyHours.from")} error={timeError(index, "from")}>
                      {(control) => <input {...control} type="time" value={w.from} disabled={locked} onChange={(e) => setWindow(index, { from: e.target.value })} />}
                    </Field>
                    {w.to === midnight ? null : (
                      <Field label={t("happyHours.to")} error={timeError(index, "to")}>
                        {(control) => <input {...control} type="time" value={w.to} disabled={locked} onChange={(e) => setWindow(index, { to: e.target.value })} />}
                      </Field>
                    )}
                  </div>
                  <label className="ncf-happy-window__midnight">
                    <input
                      type="checkbox"
                      checked={w.to === midnight}
                      disabled={locked}
                      onChange={(e) => setWindow(index, { to: e.target.checked ? midnight : "23:00" })}
                    />
                    {t("happyHours.untilMidnight")}
                  </label>
                  {w.to === midnight && failed(index, "to") ? <p className="ncf-field__error">{timeError(index, "to")}</p> : null}
                  <NumberField
                    label={t("happyHours.bonusPercent")}
                    value={w.bonusPercent}
                    onChange={(bonusPercent) => setWindow(index, { bonusPercent })}
                    disabled={locked}
                    error={failed(index, "bonusPercent") ? t("form.range", happyBonusRange) : undefined}
                  />
                </Stack>
              </fieldset>
            ))}
            {refused === "windows" ? <p className="ncf-field__error">{t("happyHours.refused")}</p> : null}
            <div>
              <Button variant="secondary" disabled={locked || value.windows.length >= maxWindows} onClick={() => onChange(addWindow(value))}>
                {t("happyHours.add")}
              </Button>
            </div>
          </>
        ) : null}
      </Stack>
    </fieldset>
  );
}
