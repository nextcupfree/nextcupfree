// Form state of the Referral block of a program (docs/protocol.md, «Приглашение друга»).
import type { ProgramLike } from "@nextcupfree/mechanics";
import type { ReferralConfig } from "@nextcupfree/sdk";
import { mainCounter } from "../../shared/programs.ts";

export type ReferralNumber = "referrerBonus" | "friendBonus" | "maxPer30Days";
export type ReferralField = "counter" | ReferralNumber;

/** Off keeps the numbers, so turning it back on restores them. */
export type ReferralForm = { on: boolean; counter: string } & Record<ReferralNumber, number | undefined>;

/** Allowed values and the values a new block starts with. */
export const referralRanges: Record<ReferralNumber, { min: number; max: number; initial: number }> = {
  referrerBonus: { min: 1, max: 100, initial: 1 },
  friendBonus: { min: 0, max: 100, initial: 1 },
  maxPer30Days: { min: 1, max: 100, initial: 5 },
};

const numbers: readonly ReferralNumber[] = ["referrerBonus", "friendBonus", "maxPer30Days"];

/** The counter a block uses: the chosen one while the program has it, else the program's main counter. */
function counterOf(form: Pick<ReferralForm, "counter">, program: ProgramLike): string {
  return Object.hasOwn(program.counters, form.counter) ? form.counter : (mainCounter(program) ?? form.counter);
}

export function referralForm(referral: ReferralConfig | null | undefined, program: ProgramLike): ReferralForm {
  if (!referral) {
    return {
      on: false,
      counter: mainCounter(program) ?? "",
      referrerBonus: referralRanges.referrerBonus.initial,
      friendBonus: referralRanges.friendBonus.initial,
      maxPer30Days: referralRanges.maxPer30Days.initial,
    };
  }
  const { counter, referrerBonus, friendBonus, maxPer30Days } = referral;
  return { on: true, counter, referrerBonus, friendBonus, maxPer30Days };
}

/** The protocol block; `null` turns referrals off. Call only for a form without errors. */
export function toReferral(form: ReferralForm, program: ProgramLike): ReferralConfig | null {
  if (!form.on) return null;
  return {
    counter: counterOf(form, program),
    referrerBonus: form.referrerBonus ?? referralRanges.referrerBonus.initial,
    friendBonus: form.friendBonus ?? referralRanges.friendBonus.initial,
    maxPer30Days: form.maxPer30Days ?? referralRanges.maxPer30Days.initial,
  };
}

/** The cheapest reward of a counter, if it has rewards. */
export function cheapestReward(program: ProgramLike, counter: string): number | undefined {
  const costs = program.rewards.filter((r) => r.counter === counter).map((r) => r.cost);
  return costs.length > 0 ? Math.min(...costs) : undefined;
}

/**
 * Fields of a block that is on with a value out of range (`range`), or a friend's bonus that with
 * the counter's welcome reaches the cheapest reward (`welcome`, the server's anti-farming rule).
 */
export function referralErrors(form: ReferralForm, program: ProgramLike): Partial<Record<ReferralField, "range" | "welcome">> {
  const out: Partial<Record<ReferralField, "range" | "welcome">> = {};
  if (!form.on) return out;
  for (const field of numbers) {
    const value = form[field];
    const { min, max } = referralRanges[field];
    if (value === undefined || !Number.isInteger(value) || value < min || value > max) out[field] = "range";
  }
  const counter = counterOf(form, program);
  const cheapest = cheapestReward(program, counter);
  const welcome = program.counters[counter]?.welcome ?? 0;
  if (!out.friendBonus && cheapest !== undefined && welcome + (form.friendBonus ?? 0) >= cheapest) out.friendBonus = "welcome";
  return out;
}

/** The field a refused path (`referral.<field>`) points at; the block itself → its counter. */
export function referralField(path: string): ReferralField | undefined {
  const [head, field] = path.split(".");
  if (head !== "referral") return undefined;
  return field === "referrerBonus" || field === "friendBonus" || field === "maxPer30Days" ? field : "counter";
}
