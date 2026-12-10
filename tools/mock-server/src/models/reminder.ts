// Reminder rules that do not depend on state: occasions, due and fresh windows, config ranges
// (docs/protocol.md, «Напоминания»).
import { invalid } from "../platform/errors.ts";
import { expiresAt } from "./expiry.ts";
import { intlTag, type Locale } from "./locale.ts";
import type { S } from "../store/store.ts";

export type ReminderRule = keyof S["Reminders"];
export type ReminderKind = `reminder.${ReminderRule}`;
/** Rules counted in `afterDays` from their occasion. */
type AfterRule = Exclude<ReminderRule, "expiring">;
type BalanceRule = Exclude<AfterRule, "winBack">;
/** What occasions need of a reward. */
type RewardLike = Pick<S["Reward"], "counter" | "cost"> & { id?: string };

const dayMs = 86400_000;
/** An occasion stays fresh this many days after it became due. */
export const freshDays = 30;
/** Minimum time between two Reminders of a business to one Customer. */
export const spacingMs = dayMs;

const ranges: Record<AfterRule, { min: number; max: number }> = {
  almostThere: { min: 1, max: 90 },
  rewardWaiting: { min: 1, max: 90 },
  winBack: { min: 7, max: 365 },
};

/** `beforeDays` of `expiring`. */
const expiringRange = { min: 1, max: 30 };

/** Checks `afterDays` of every rule and `beforeDays` of `expiring` (the contract checks the shape; the server owns the ranges). */
export function validateReminders(reminders: S["Reminders"] | undefined, prefix = ""): void {
  if (!reminders) return;
  const beforeDays = reminders.expiring?.beforeDays;
  if (beforeDays !== undefined && (!Number.isInteger(beforeDays) || beforeDays < expiringRange.min || beforeDays > expiringRange.max)) {
    throw invalid(`${prefix}reminders.expiring.beforeDays`, `beforeDays of expiring must be an integer from ${expiringRange.min} to ${expiringRange.max}`);
  }
  for (const [rule, { min, max }] of Object.entries(ranges) as Array<[AfterRule, { min: number; max: number }]>) {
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

/** `expiring` needs a counter with expiry (`expireAfterDays` of the counters) and must come before the soonest one. */
export function validateExpiring(reminders: S["Reminders"] | undefined, expireAfterDays: number[], prefix = ""): void {
  const expiring = reminders?.expiring;
  if (!expiring) return;
  if (expireAfterDays.length === 0) throw invalid(`${prefix}reminders.expiring`, "expiring needs a counter with expireAfterDays");
  const soonest = Math.min(...expireAfterDays);
  if (expiring.beforeDays >= soonest) throw invalid(`${prefix}reminders.expiring.beforeDays`, `beforeDays must be below the smallest expireAfterDays (${soonest})`);
}

export type ExpiringOccasion = { counter: string; at: number; dueFrom: number; staleFrom: number };

/**
 * `expiring` occasions of a program for one Customer: every counter with `expireAfterDays` and a
 * balance above 0, due `beforeDays` before its expiry and fresh until the expiry itself.
 */
export function expiringOccasions(
  program: { counters: S["ProgramConfig"]["counters"]; reminders?: S["Reminders"] },
  balances: Record<string, number>,
  changedAt: Record<string, number>,
): ExpiringOccasion[] {
  const rule = program.reminders?.expiring;
  if (!rule) return [];
  const out: ExpiringOccasion[] = [];
  for (const [counter, balance] of Object.entries(balances)) {
    const config = program.counters[counter];
    const at = changedAt[counter];
    if (!config || at === undefined) continue;
    const staleFrom = expiresAt(config, balance, at);
    if (staleFrom === undefined) continue;
    out.push({ counter, at, dueFrom: staleFrom - rule.beforeDays * dayMs, staleFrom });
  }
  return out;
}

/** The `winBack` afterDays of a business: the smallest of its active programs. */
export function winBackDays(programs: Array<{ active: boolean; reminders?: S["Reminders"] }>): number | undefined {
  const days = programs.filter((p) => p.active).flatMap((p) => (p.reminders?.winBack ? [p.reminders.winBack.afterDays] : []));
  return days.length ? Math.min(...days) : undefined;
}

type Texts = { title: string; body: string };
const texts: Record<Locale, Record<AfterRule, (business: string, reward: string) => Texts>> = {
  ru: {
    almostThere: (b, r) => ({ title: `${b}: осталась 1 отметка`, body: `Ещё одна отметка — и «${r}» ваша.` }),
    rewardWaiting: (b, r) => ({ title: `${b}: награда ждёт`, body: `Вы накопили на «${r}». Заберите её в следующий визит.` }),
    winBack: (b) => ({ title: `${b} скучает по вам`, body: "Давно не виделись! Загляните — ваша карта ждёт." }),
  },
  en: {
    almostThere: (b, r) => ({ title: `${b}: 1 stamp to go`, body: `One more stamp and “${r}” is yours.` }),
    rewardWaiting: (b, r) => ({ title: `${b}: your reward is waiting`, body: `You have enough for “${r}”. Pick it up on your next visit.` }),
    winBack: (b) => ({ title: `${b} misses you`, body: "It has been a while! Drop by — your card is waiting." }),
  },
  kk: {
    almostThere: (b, r) => ({ title: `${b}: 1 белгі қалды`, body: `Тағы бір белгі — және «${r}» сіздікі.` }),
    rewardWaiting: (b, r) => ({ title: `${b}: сыйлық күтіп тұр`, body: `Сіз «${r}» үшін жинадыңыз. Келесі келгенде алып кетіңіз.` }),
    winBack: (b) => ({ title: `${b} сізді сағынды`, body: "Көптен көрінбедіңіз! Келіңіз — картаңыз сізді күтіп тұр." }),
  },
  uz: {
    almostThere: (b, r) => ({ title: `${b}: 1 ta belgi qoldi`, body: `Yana bitta belgi — va “${r}” sizniki.` }),
    rewardWaiting: (b, r) => ({ title: `${b}: sovgʻa sizni kutmoqda`, body: `Siz “${r}” uchun yetarlicha yigʻdingiz. Keyingi tashrifingizda olib keting.` }),
    winBack: (b) => ({ title: `${b} sizni sogʻindi`, body: "Ancha vaqtdan beri koʻrinmadingiz! Kiring — kartangiz sizni kutmoqda." }),
  },
  de: {
    almostThere: (b, r) => ({ title: `${b}: noch 1 Stempel`, body: `Noch ein Stempel und „${r}“ gehört Ihnen.` }),
    rewardWaiting: (b, r) => ({ title: `${b}: Ihre Prämie wartet`, body: `Sie haben genug für „${r}“. Holen Sie sie beim nächsten Besuch ab.` }),
    winBack: (b) => ({ title: `${b} vermisst Sie`, body: "Lange nicht gesehen! Schauen Sie vorbei — Ihre Karte wartet." }),
  },
};

/** The word for a Reward without a title. */
const rewardWord: Record<Locale, string> = { ru: "награда", en: "reward", kk: "сыйлық", uz: "sovgʻa", de: "Prämie" };

/** Title and body of a Reminder in the Owner's language. */
export function reminderTexts(rule: AfterRule, locale: Locale, business: string, reward?: string): Texts {
  return texts[locale][rule](business, reward ?? rewardWord[locale]);
}

const expiring: Record<Locale, (business: string, balance: number, date: string) => Texts> = {
  ru: (b, n, d) => ({ title: `${b}: баланс скоро сгорит`, body: `${n} на вашей карте сгорят ${d}. Загляните, чтобы сохранить их.` }),
  en: (b, n, d) => ({ title: `${b}: your balance expires soon`, body: `${n} on your card expire on ${d}. Drop by to keep them.` }),
  kk: (b, n, d) => ({ title: `${b}: баланс жақында күйеді`, body: `Картаңыздағы ${n} ${d} күйеді. Сақтап қалу үшін келіңіз.` }),
  uz: (b, n, d) => ({ title: `${b}: balans tez orada yonib ketadi`, body: `Kartangizdagi ${n} ${d} kuni yonib ketadi. Saqlab qolish uchun kiring.` }),
  de: (b, n, d) => ({ title: `${b}: Ihr Guthaben verfällt bald`, body: `${n} auf Ihrer Karte verfallen am ${d}. Schauen Sie vorbei, um sie zu behalten.` }),
};

/** Title and body of an `expiring` Reminder: the balance and the day it expires in the Customer's time zone. */
export function expiringTexts(locale: Locale, business: string, balance: number, expiresAt: number, timeZone: string): Texts {
  const date = new Intl.DateTimeFormat(intlTag[locale], { day: "numeric", month: "long", timeZone }).format(expiresAt);
  return expiring[locale](business, balance, date);
}

/** The reward a Reminder names: the best covered one for `rewardWaiting`, the next one for `almostThere`. */
export function reminderReward<R extends RewardLike>(rewards: R[], counter: string, balance: number, kind: BalanceRule): R | undefined {
  const own = rewards.filter((r) => r.counter === counter);
  if (kind === "rewardWaiting") return own.filter((r) => r.cost <= balance).sort((a, b) => b.cost - a.cost)[0];
  return own.find((r) => r.cost === balance + 1);
}
