// Happy hours (docs/protocol.md «Счастливые часы», ADR-0013): config checks, the window of a local
// time and the happy hour bonus of an accrual.
import { invalid as invalidField } from "../platform/errors.ts";
import type { S } from "../store/store.ts";

type Config = { happyHours?: S["HappyHoursConfig"] | undefined };
type Window = Pick<S["HappyHoursWindow"], "days" | "from" | "to" | "bonusPercent">;

/** Minutes since midnight of `HH:MM`; `24:00` is 1440. */
export function minutesOf(time: string): number {
  const [h = "0", m = "0"] = time.split(":");
  return Number(h) * 60 + Number(m);
}

/** Days unique and `from` before `to` in every window (the contract checks the shape and ranges). */
export function validateHappyHours(config: Config, prefix = ""): void {
  const windows = config.happyHours?.windows;
  if (!windows) return;
  windows.forEach((w, i) => {
    const invalid = (field: string, message: string) => invalidField(`${prefix}happyHours.windows.${i}.${field}`, message);
    if (new Set(w.days).size !== w.days.length) throw invalid("days", "days must not repeat");
    if (minutesOf(w.from) >= minutesOf(w.to)) throw invalid("to", "a window must end after it starts (split windows across midnight)");
  });
}

/** The window of a local ISO weekday and minute with the largest bonus; undefined outside every window. */
export function matchWindow<W extends Window>(windows: readonly W[], weekday: number, minute: number): W | undefined {
  let best: W | undefined;
  for (const w of windows) {
    if (!w.days.includes(weekday) || minute < minutesOf(w.from) || minute >= minutesOf(w.to)) continue;
    if (!best || w.bonusPercent > best.bonusPercent) best = w;
  }
  return best;
}

/** The happy hour bonus of an accrual of `amount` units, rounded down. */
export function happyHourBonus(amount: number, bonusPercent: number): number {
  return Math.floor((amount * bonusPercent) / 100);
}

/** The block as stored: the guest-only `timeZone` is ignored on write. */
export function storedHappyHours(config: S["HappyHoursConfig"]): S["HappyHoursConfig"] {
  return { windows: structuredClone(config.windows) };
}
