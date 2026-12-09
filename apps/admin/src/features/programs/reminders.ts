// Form state of the Reminder rules of a program (docs/protocol.md, «Напоминания»).
import type { Reminders } from "@nextcupfree/sdk";

export const reminderKinds = ["almostThere", "rewardWaiting", "winBack", "expiring"] as const;
export type ReminderKind = (typeof reminderKinds)[number];

/** One rule in the form: off rules keep their days so turning them back on restores them. */
export type ReminderRuleForm = { on: boolean; days: number | undefined };
export type ReminderForm = Record<ReminderKind, ReminderRuleForm>;

/** Allowed days per rule and the days a rule starts with; `expiring` counts days before the expiry, the others days after. */
export const reminderRanges: Record<ReminderKind, { min: number; max: number; initial: number }> = {
  almostThere: { min: 1, max: 90, initial: 7 },
  rewardWaiting: { min: 1, max: 90, initial: 3 },
  winBack: { min: 7, max: 365, initial: 30 },
  expiring: { min: 1, max: 30, initial: 3 },
};

function daysOf(reminders: Reminders | undefined, kind: ReminderKind): number | undefined {
  return kind === "expiring" ? reminders?.expiring?.beforeDays : reminders?.[kind]?.afterDays;
}

export function remindersForm(reminders: Reminders | undefined): ReminderForm {
  const rule = (kind: ReminderKind): ReminderRuleForm => {
    const days = daysOf(reminders, kind);
    return days === undefined ? { on: false, days: reminderRanges[kind].initial } : { on: true, days };
  };
  return { almostThere: rule("almostThere"), rewardWaiting: rule("rewardWaiting"), winBack: rule("winBack"), expiring: rule("expiring") };
}

/** The protocol block: only the rules of `kinds` that are on; `{}` turns every rule off. */
export function toReminders(form: ReminderForm, kinds: readonly ReminderKind[] = reminderKinds): Reminders {
  const out: Reminders = {};
  for (const kind of kinds) {
    const { on, days } = form[kind];
    if (!on || days === undefined) continue;
    if (kind === "expiring") out.expiring = { beforeDays: days };
    else out[kind] = { afterDays: days };
  }
  return out;
}

/** Rules of `kinds` that are on with days out of their range. */
export function reminderErrors(form: ReminderForm, kinds: readonly ReminderKind[] = reminderKinds): Partial<Record<ReminderKind, true>> {
  const out: Partial<Record<ReminderKind, true>> = {};
  for (const kind of kinds) {
    const { on, days } = form[kind];
    const { min, max } = reminderRanges[kind];
    if (on && (days === undefined || !Number.isInteger(days) || days < min || days > max)) out[kind] = true;
  }
  return out;
}

/** The rule a refused field (`reminders.<kind>…`) points at. */
export function reminderField(path: string): ReminderKind | undefined {
  const [head, kind] = path.split(".");
  return head === "reminders" && (reminderKinds as readonly string[]).includes(kind ?? "") ? (kind as ReminderKind) : undefined;
}
