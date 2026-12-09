// Form state of the Reminder rules of a program (docs/protocol.md, «Напоминания»).
import type { Reminders } from "@nextcupfree/sdk";

export const reminderKinds = ["almostThere", "rewardWaiting", "winBack"] as const;
export type ReminderKind = (typeof reminderKinds)[number];

/** One rule in the form: off rules keep their days so turning them back on restores them. */
export type ReminderRuleForm = { on: boolean; afterDays: number | undefined };
export type ReminderForm = Record<ReminderKind, ReminderRuleForm>;

/** Allowed `afterDays` per rule and the days a rule starts with. */
export const reminderRanges: Record<ReminderKind, { min: number; max: number; initial: number }> = {
  almostThere: { min: 1, max: 90, initial: 7 },
  rewardWaiting: { min: 1, max: 90, initial: 3 },
  winBack: { min: 7, max: 365, initial: 30 },
};

export function remindersForm(reminders: Reminders | undefined): ReminderForm {
  const rule = (kind: ReminderKind): ReminderRuleForm => {
    const days = reminders?.[kind]?.afterDays;
    return days === undefined ? { on: false, afterDays: reminderRanges[kind].initial } : { on: true, afterDays: days };
  };
  return { almostThere: rule("almostThere"), rewardWaiting: rule("rewardWaiting"), winBack: rule("winBack") };
}

/** The protocol block: only the rules that are on; `{}` turns every rule off. */
export function toReminders(form: ReminderForm): Reminders {
  const out: Reminders = {};
  for (const kind of reminderKinds) {
    const { on, afterDays } = form[kind];
    if (on && afterDays !== undefined) out[kind] = { afterDays };
  }
  return out;
}

/** Rules that are on with days out of their range. */
export function reminderErrors(form: ReminderForm): Partial<Record<ReminderKind, true>> {
  const out: Partial<Record<ReminderKind, true>> = {};
  for (const kind of reminderKinds) {
    const { on, afterDays } = form[kind];
    const { min, max } = reminderRanges[kind];
    if (on && (afterDays === undefined || !Number.isInteger(afterDays) || afterDays < min || afterDays > max)) out[kind] = true;
  }
  return out;
}

/** The rule a refused field (`reminders.<kind>…`) points at. */
export function reminderField(path: string): ReminderKind | undefined {
  const [head, kind] = path.split(".");
  return head === "reminders" && (reminderKinds as readonly string[]).includes(kind ?? "") ? (kind as ReminderKind) : undefined;
}
