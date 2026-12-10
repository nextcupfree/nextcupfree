// Form state of the happy hours of a program (docs/protocol.md «Счастливые часы»).
import type { HappyHoursConfig } from "@nextcupfree/sdk";

/** One window: ISO weekdays 1–7, local `HH:MM`; `to` may be `24:00`. */
export type HappyWindowForm = { days: number[]; from: string; to: string; bonusPercent: number | undefined };

/** Off keeps the windows, so turning it back on restores them. */
export type HappyHoursForm = { on: boolean; windows: HappyWindowForm[] };

export const maxWindows = 10;
export const happyBonusRange = { min: 1, max: 500 };
export const midnight = "24:00";
export const weekdays = [1, 2, 3, 4, 5, 6, 7] as const;
/** A new window: weekdays 15:00–17:00, +100 %. */
const newWindow = (): HappyWindowForm => ({ days: [1, 2, 3, 4, 5], from: "15:00", to: "17:00", bonusPercent: 100 });

export function happyHoursForm(config: HappyHoursConfig | null | undefined): HappyHoursForm {
  if (!config) return { on: false, windows: [] };
  return { on: true, windows: config.windows.map((w) => ({ days: [...w.days], from: w.from, to: w.to, bonusPercent: w.bonusPercent })) };
}

/** The protocol block (the guest-only `timeZone` is never sent); `null` turns happy hours off. Call only without errors. */
export function toHappyHours(form: HappyHoursForm): HappyHoursConfig | null {
  if (!form.on) return null;
  return {
    windows: form.windows.map((w) => ({
      days: [...w.days].sort((a, b) => a - b),
      from: w.from,
      to: w.to,
      bonusPercent: w.bonusPercent ?? happyBonusRange.min,
    })),
  };
}

export function turnHappyHours(form: HappyHoursForm, on: boolean): HappyHoursForm {
  return on && form.windows.length === 0 ? { on, windows: [newWindow()] } : { ...form, on };
}

export function addWindow(form: HappyHoursForm): HappyHoursForm {
  return form.windows.length >= maxWindows ? form : { ...form, windows: [...form.windows, newWindow()] };
}

const minutesOf = (time: string) => {
  const [h = "", m = ""] = time.split(":");
  return /^\d{2}$/.test(h) && /^\d{2}$/.test(m) ? Number(h) * 60 + Number(m) : Number.NaN;
};

export type WindowErrors = Partial<{ days: "required"; from: "time"; to: "time" | "order"; bonusPercent: "range" }>;

/** Client pre-checks of a block that is on (the server checks again): a day, valid times, `from` before `to`, the bonus range. */
export function happyHoursErrors(form: HappyHoursForm): WindowErrors[] {
  if (!form.on) return [];
  return form.windows.map((w) => {
    const errors: WindowErrors = {};
    if (w.days.length === 0) errors.days = "required";
    const from = minutesOf(w.from);
    const to = minutesOf(w.to);
    if (Number.isNaN(from) || from >= 24 * 60) errors.from = "time";
    if (Number.isNaN(to) || to > 24 * 60) errors.to = "time";
    else if (!errors.from && from >= to) errors.to = "order";
    const bonus = w.bonusPercent;
    if (bonus === undefined || !Number.isInteger(bonus) || bonus < happyBonusRange.min || bonus > happyBonusRange.max) errors.bonusPercent = "range";
    return errors;
  });
}

export function hasHappyHoursErrors(errors: readonly WindowErrors[]): boolean {
  return errors.some((e) => Object.keys(e).length > 0);
}

/** The form field a refused path (`happyHours.windows.<i>.<field>`) points at, else `windows`. */
export function happyHoursField(path: string): string | undefined {
  const parts = path.split(".");
  if (parts[0] !== "happyHours") return undefined;
  const [, head, index, field] = parts;
  if (head === "windows" && index !== undefined && /^\d+$/.test(index) && (field === "days" || field === "from" || field === "to" || field === "bonusPercent")) {
    return `windows.${index}.${field}`;
  }
  return "windows";
}
