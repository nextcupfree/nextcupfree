import { NumberField, Stack, Switch, useT } from "@nextcupfree/ui";
import { OfferFields } from "../../shared/OfferFields.tsx";
import { newOffer, type OfferField, type OfferProgram } from "../../shared/offer-terms.ts";
import { programsMessages } from "./messages.ts";
import { reminderErrors, reminderRanges, type ReminderForm, type ReminderKind } from "./reminders.ts";

/** The rules a stamps Program offers without an expiry. */
const defaultKinds: readonly ReminderKind[] = ["almostThere", "rewardWaiting", "winBack"];

export type RemindersSectionProps = {
  value: ReminderForm;
  onChange: (value: ReminderForm) => void;
  /** The program as edited: the bonus of the win-back rule goes to its counter. */
  program: OfferProgram;
  /** Rules to show, in this order (by the mechanic and whether balances expire). */
  kinds?: readonly ReminderKind[];
  /** A rule whose days the server refused on the last save. */
  refused?: ReminderKind | undefined;
  /** A field of the win-back bonus the server refused on the last save. */
  refusedOffer?: OfferField | undefined;
  /** The plan has no Reminders: the rules are shown but not edited. */
  locked?: boolean;
};

/** Reminder rules of a program: a switch and the days per kind. */
export function RemindersSection({ value, onChange, program, kinds = defaultKinds, refused, refusedOffer, locked = false }: RemindersSectionProps) {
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
              {rule.on && kind === "winBack" ? (
                <Switch
                  label={t("reminders.offer")}
                  hint={t("reminders.offer.hint")}
                  checked={rule.offer !== undefined}
                  disabled={locked}
                  onChange={(on) => set(kind, { offer: on ? newOffer(program) : undefined })}
                />
              ) : null}
              {rule.on && kind === "winBack" && rule.offer ? (
                <OfferFields value={rule.offer} onChange={(offer) => set(kind, { offer })} program={program} refused={refusedOffer} disabled={locked} />
              ) : null}
            </Stack>
          );
        })}
      </Stack>
    </fieldset>
  );
}
