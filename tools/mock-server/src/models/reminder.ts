// Reminder rules that do not depend on state: occasions, due and fresh windows, config ranges
// (docs/protocol.md, «Напоминания»).
import { invalid } from "../platform/errors.ts";
import type { S } from "../store/store.ts";

export type ReminderRule = keyof S["Reminders"];
export type ReminderKind = `reminder.${ReminderRule}`;
type BalanceRule = Exclude<ReminderRule, "winBack">;
/** What occasions need of a reward. */
type RewardLike = Pick<S["Reward"], "counter" | "cost"> & { id?: string };

const dayMs = 86400_000;
/** An occasion stays fresh this many days after it became due. */
export const freshDays = 30;
/** Minimum time between two Reminders of a business to one Customer. */
export const spacingMs = dayMs;

const ranges: Record<ReminderRule, { min: number; max: number }> = {
  almostThere: { min: 1, max: 90 },
  rewardWaiting: { min: 1, max: 90 },
  winBack: { min: 7, max: 365 },
};

/** Checks `afterDays` of every rule (the contract checks the shape; the server owns the ranges). */
export function validateReminders(reminders: S["Reminders"] | undefined, prefix = ""): void {
  if (!reminders) return;
  for (const [rule, { min, max }] of Object.entries(ranges) as Array<[ReminderRule, { min: number; max: number }]>) {
    const afterDays = reminders[rule]?.afterDays;
    if (afterDays === undefined) continue;
    if (!Number.isInteger(afterDays) || afterDays < min || afterDays > max) {
      throw invalid(`${prefix}reminders.${rule}.afterDays`, `afterDays of ${rule} must be an integer from ${min} to ${max}`);
    }
  }
}

/**
 * The balance occasion of a counter: `rewardWaiting` when the balance covers the cheapest
 * reward, `almostThere` when the next reward costs exactly one more, else none.
 */
export function occasionKind(rewards: RewardLike[], counter: string, balance: number): BalanceRule | undefined {
  if (balance <= 0) return undefined;
  const costs = rewards.filter((r) => r.counter === counter).map((r) => r.cost);
  if (costs.length === 0) return undefined;
  if (balance >= Math.min(...costs)) return "rewardWaiting";
  const next = Math.min(...costs.filter((c) => c > balance));
  return next === balance + 1 ? "almostThere" : undefined;
}

export type BalanceOccasion = { kind: BalanceRule; counter: string; at: number; afterDays: number };

/** Occasions of the enabled balance rules of a program for one Customer's balances. */
export function balanceOccasions(
  program: { rewards: RewardLike[]; reminders?: S["Reminders"] },
  balances: Record<string, number>,
  changedAt: Record<string, number>,
): BalanceOccasion[] {
  const out: BalanceOccasion[] = [];
  for (const [counter, balance] of Object.entries(balances)) {
    const kind = occasionKind(program.rewards, counter, balance);
    const rule = kind && program.reminders?.[kind];
    const at = changedAt[counter];
    if (!kind || !rule || at === undefined) continue;
    out.push({ kind, counter, at, afterDays: rule.afterDays });
  }
  return out;
}

/** `waiting` before `afterDays`, `due` for `freshDays` more days, then `stale`. */
export function occasionStage(at: number, afterDays: number, now: number): "waiting" | "due" | "stale" {
  const age = now - at;
  if (age < afterDays * dayMs) return "waiting";
  if (age < (afterDays + freshDays) * dayMs) return "due";
  return "stale";
}

/** The `winBack` afterDays of a business: the smallest of its active programs. */
export function winBackDays(programs: Array<{ active: boolean; reminders?: S["Reminders"] }>): number | undefined {
  const days = programs.filter((p) => p.active).flatMap((p) => (p.reminders?.winBack ? [p.reminders.winBack.afterDays] : []));
  return days.length ? Math.min(...days) : undefined;
}

type Texts = { title: string; body: string };
const texts: Record<"ru" | "en", Record<ReminderRule, (business: string, reward: string) => Texts>> = {
  ru: {
    almostThere: (b, r) => ({ title: `${b}: осталась 1 отметка`, body: `Ещё одна отметка — и «${r}» ваша.` }),
    rewardWaiting: (b, r) => ({ title: `${b}: награда ждёт`, body: `Вы собрали отметки на «${r}». Заберите при следующем визите.` }),
    winBack: (b) => ({ title: `${b} скучает по вам`, body: "Давно не виделись! Загляните — ваша карта ждёт." }),
  },
  en: {
    almostThere: (b, r) => ({ title: `${b}: 1 stamp to go`, body: `One more stamp and “${r}” is yours.` }),
    rewardWaiting: (b, r) => ({ title: `${b}: your reward is waiting`, body: `You have collected stamps for “${r}”. Pick it up on your next visit.` }),
    winBack: (b) => ({ title: `${b} misses you`, body: "It has been a while! Drop by — your card is waiting." }),
  },
};

/** Title and body of a Reminder in the Owner's language. */
export function reminderTexts(rule: ReminderRule, locale: "ru" | "en", business: string, reward?: string): Texts {
  return texts[locale][rule](business, reward ?? (locale === "ru" ? "награда" : "reward"));
}

/** The reward a Reminder names: the best covered one for `rewardWaiting`, the next one for `almostThere`. */
export function reminderReward<R extends RewardLike>(rewards: R[], counter: string, balance: number, kind: BalanceRule): R | undefined {
  const own = rewards.filter((r) => r.counter === counter);
  if (kind === "rewardWaiting") return own.filter((r) => r.cost <= balance).sort((a, b) => b.cost - a.cost)[0];
  return own.find((r) => r.cost === balance + 1);
}
