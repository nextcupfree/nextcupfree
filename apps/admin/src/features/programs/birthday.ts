// Form state of the birthday bonus of a program (docs/protocol.md «День рождения»).
import type { BirthdayConfig } from "@nextcupfree/sdk";

/** What the guest gets: an accrual, a percent on top of the accrual, a discount the Cashier applies, or only the text. */
export type BirthdayMode = "fixed" | "percent" | "discount" | "text";

/** Off keeps the values, so turning it back on restores them. */
export type BirthdayForm = {
  on: boolean;
  windowDays: number | undefined;
  mode: BirthdayMode;
  counter: string;
  amount: number | undefined;
  percent: number | undefined;
  discountPercent: number | undefined;
  /** Shown to the guest and the Cashier with any gift; "" is none. */
  text: string;
  greeting: boolean;
};

export const windowRange = { min: 0, max: 14, initial: 7 };
export const amountRange = { min: 1, max: 10_000 };
export const percentRange = { min: 1, max: 500 };
export const discountRange = { min: 1, max: 100 };
export const textMax = 140;

function modeOf(config: BirthdayConfig): BirthdayMode {
  if (config.discountPercent !== undefined) return "discount";
  if (config.percent !== undefined) return "percent";
  return config.amount !== undefined ? "fixed" : "text";
}

export function birthdayForm(config: BirthdayConfig | null | undefined, counters: readonly string[]): BirthdayForm {
  const counter = config?.counter ?? counters[0] ?? "";
  if (!config) return { on: false, windowDays: windowRange.initial, mode: "fixed", counter, amount: 1, percent: 50, discountPercent: 10, text: "", greeting: true };
  return {
    on: true,
    windowDays: config.windowDays,
    mode: modeOf(config),
    counter,
    amount: config.amount ?? 1,
    percent: config.percent ?? 50,
    discountPercent: config.discountPercent ?? 10,
    text: config.text ?? "",
    greeting: config.greeting !== false,
  };
}

/** The fields of the chosen gift only. */
function gift(form: BirthdayForm): Partial<BirthdayConfig> {
  switch (form.mode) {
    case "fixed":
      return { counter: form.counter, amount: form.amount ?? amountRange.min };
    case "percent":
      return { percent: form.percent ?? percentRange.min };
    case "discount":
      return { discountPercent: form.discountPercent ?? discountRange.min };
    case "text":
      return {};
  }
}

/** The protocol block; `null` turns the bonus off. Call only without errors. */
export function toBirthday(form: BirthdayForm): BirthdayConfig | null {
  if (!form.on) return null;
  const text = form.text.trim();
  return { windowDays: form.windowDays ?? windowRange.initial, ...gift(form), ...(text ? { text } : {}), greeting: form.greeting };
}

export type BirthdayErrors = Partial<{ windowDays: "range"; amount: "range"; percent: "range"; discountPercent: "range"; text: "required" | "long" }>;

const inRange = (v: number | undefined, r: { min: number; max: number }) => v !== undefined && Number.isInteger(v) && v >= r.min && v <= r.max;

/** Client pre-checks of a block that is on: the window, the value of the chosen mode and the text. */
export function birthdayErrors(form: BirthdayForm): BirthdayErrors {
  if (!form.on) return {};
  const out: BirthdayErrors = {};
  if (!inRange(form.windowDays, windowRange)) out.windowDays = "range";
  if (form.mode === "fixed" && !inRange(form.amount, amountRange)) out.amount = "range";
  if (form.mode === "percent" && !inRange(form.percent, percentRange)) out.percent = "range";
  if (form.mode === "discount" && !inRange(form.discountPercent, discountRange)) out.discountPercent = "range";
  const length = [...form.text.trim()].length;
  if (length > textMax) out.text = "long";
  else if (length === 0 && form.mode === "text") out.text = "required";
  return out;
}

/** The form field a refused path (`birthday.<field>`) points at: the counter goes with the amount. */
export function birthdayField(path: string): string | undefined {
  const parts = path.split(".");
  if (parts[0] !== "birthday") return undefined;
  const field = parts[1];
  if (field === "windowDays" || field === "percent" || field === "amount" || field === "discountPercent" || field === "text") return field;
  if (field === "counter") return "amount";
  return "birthday";
}
