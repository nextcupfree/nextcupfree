// Form state of the birthday bonus of a program (docs/protocol.md «День рождения»).
import type { BirthdayConfig } from "@nextcupfree/sdk";

export type BirthdayMode = "fixed" | "percent";

/** Off keeps the values, so turning it back on restores them. */
export type BirthdayForm = {
  on: boolean;
  windowDays: number | undefined;
  mode: BirthdayMode;
  counter: string;
  amount: number | undefined;
  percent: number | undefined;
  greeting: boolean;
};

export const windowRange = { min: 0, max: 14, initial: 7 };
export const amountRange = { min: 1, max: 10_000 };
export const percentRange = { min: 1, max: 500 };

export function birthdayForm(config: BirthdayConfig | null | undefined, counters: readonly string[]): BirthdayForm {
  const counter = config?.counter ?? counters[0] ?? "";
  if (!config) return { on: false, windowDays: windowRange.initial, mode: "fixed", counter, amount: 1, percent: 50, greeting: true };
  return {
    on: true,
    windowDays: config.windowDays,
    mode: config.percent !== undefined ? "percent" : "fixed",
    counter,
    amount: config.amount ?? 1,
    percent: config.percent ?? 50,
    greeting: config.greeting !== false,
  };
}

/** The protocol block; `null` turns the bonus off. Call only without errors. */
export function toBirthday(form: BirthdayForm): BirthdayConfig | null {
  if (!form.on) return null;
  const windowDays = form.windowDays ?? windowRange.initial;
  if (form.mode === "percent") return { windowDays, percent: form.percent ?? percentRange.min, greeting: form.greeting };
  return { windowDays, counter: form.counter, amount: form.amount ?? amountRange.min, greeting: form.greeting };
}

export type BirthdayErrors = Partial<{ windowDays: "range"; amount: "range"; percent: "range" }>;

const inRange = (v: number | undefined, r: { min: number; max: number }) => v !== undefined && Number.isInteger(v) && v >= r.min && v <= r.max;

/** Client pre-checks of a block that is on: the window and the value of the chosen mode. */
export function birthdayErrors(form: BirthdayForm): BirthdayErrors {
  if (!form.on) return {};
  const out: BirthdayErrors = {};
  if (!inRange(form.windowDays, windowRange)) out.windowDays = "range";
  if (form.mode === "fixed" && !inRange(form.amount, amountRange)) out.amount = "range";
  if (form.mode === "percent" && !inRange(form.percent, percentRange)) out.percent = "range";
  return out;
}

/** The form field a refused path (`birthday.<field>`) points at: the counter goes with the amount. */
export function birthdayField(path: string): string | undefined {
  const parts = path.split(".");
  if (parts[0] !== "birthday") return undefined;
  const field = parts[1];
  if (field === "windowDays" || field === "percent" || field === "amount") return field;
  if (field === "counter") return "amount";
  return "birthday";
}
