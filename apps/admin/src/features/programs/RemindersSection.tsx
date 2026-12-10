import { NumberField, Stack, Switch, useT } from "@nextcupfree/ui";
import { programsMessages } from "./messages.ts";
import { reminderErrors, reminderRanges, type ReminderForm, type ReminderKind } from "./reminders.ts";

/** The rules a stamps Program offers without an expiry. */
const defaultKinds: readonly ReminderKind[] = ["almostThere", "rewardWaiting", "winBack"];

export type RemindersSectionProps = {
  value: ReminderForm;
  onChange: (value: ReminderForm) => void;
  /** Rules to show, in this order (by the mechanic and whether balances expire). */
  kinds?: readonly ReminderKind[];
  /** A rule whose days the server refused on the last save. */
  refused?: ReminderKind | undefined;
  /** The plan has no Reminders: the rules are shown but not edited. */
  locked?: boolean;
};

/** Reminder rules of a program: a switch and the days per kind. */
export function RemindersSection({ value, onChange, kinds = defaultKinds, refused, locked = false }: RemindersSectionProps) {
  const t = useT(programsMessages);
  const errors = reminderErrors(value, kinds);
  const set = (kind: ReminderKind, rule: Partial<ReminderForm[ReminderKind]>) => onChange({ ...value, [kind]: { ...value[kind], ...rule } });
  return (
    <fieldset className="ncf-reminders">
      <legend>{t("reminders.title")}</legend>
      <Stack gap={3}>
        <p className="ncf-reminders__hint">{t("reminders.hint")}</p>
        {kinds.map((kind) => {
          const rule = value[kind];
          const { min, max } = reminderRanges[kind];
          const invalid = errors[kind] === true || refused === kind;
          return (
            <Stack gap={2} key={kind}>
              <Switch label={t(`reminders.${kind}`)} hint={t(`reminders.${kind}.hint`)} checked={rule.on} disabled={locked} onChange={(on) => set(kind, { on })} />
              {rule.on ? (
                <NumberField
                  label={t(`reminders.${kind}.days`)}
                  value={rule.days}
                  onChange={(days) => set(kind, { days })}
                  disabled={locked}
                  error={invalid ? t("reminders.range", { min, max }) : undefined}
                />
              ) : null}
            </Stack>
          );
        })}
      </Stack>
    </fieldset>
  );
}
