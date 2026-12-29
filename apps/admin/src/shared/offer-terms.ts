// The terms of a Personal offer in a form: a Broadcast and the win-back Reminder share them (docs/protocol.md, «Персональные предложения»).
import type { WinBackOffer } from "@nextcupfree/sdk";
import { mainCounter } from "./programs.ts";
import type { ProgramEntity } from "./types.ts";

/** What an offer needs to know about its Program: a saved one or the one being edited. */
export type OfferProgram = Pick<ProgramEntity, "counters" | "rewards">;
export type OfferForm = { counter: string; amount: number | undefined; validDays: number | undefined };
export type OfferField = keyof OfferForm;

export const validDaysRange = { min: 1, max: 30, initial: 7 };
const amountMax = 1000;

export function newOffer(program: OfferProgram): OfferForm {
  return { counter: mainCounter(program) ?? "", amount: 1, validDays: validDaysRange.initial };
}

/** The bonus must be less than the cheapest Reward of its counter; `max` is 0 when that Reward costs 1. */
export function offerAmountRange(program: OfferProgram, counter: string): { min: number; max: number } {
  const costs = program.rewards.filter((r) => r.counter === counter).map((r) => r.cost);
  return { min: 1, max: Math.min(amountMax, ...costs.map((cost) => cost - 1)) };
}

const within = (value: number | undefined, { min, max }: { min: number; max: number }) => value !== undefined && Number.isInteger(value) && value >= min && value <= max;

export function offerErrors(offer: OfferForm, program: OfferProgram): Partial<Record<OfferField, true>> {
  const out: Partial<Record<OfferField, true>> = {};
  if (!Object.hasOwn(program.counters, offer.counter)) out.counter = true;
  if (!within(offer.amount, offerAmountRange(program, offer.counter))) out.amount = true;
  if (!within(offer.validDays, validDaysRange)) out.validDays = true;
  return out;
}

/** The protocol block, or undefined while a number is empty. */
export function toOffer({ counter, amount, validDays }: OfferForm): WinBackOffer | undefined {
  return amount === undefined || validDays === undefined ? undefined : { counter, amount, validDays };
}

/** The part of the offer a refused field under `prefix` points at (`offer.amount` → `amount`). */
export function offerField(path: string, prefix: string): OfferField | undefined {
  if (!path.startsWith(`${prefix}.`)) return undefined;
  const field = path.slice(prefix.length + 1);
  return field === "counter" || field === "amount" || field === "validDays" ? field : undefined;
}

/** A moment of the last day of an offer sent at `now`. */
export function offerLastDay(now: number, validDays: number): Date {
  const at = new Date(now);
  // Noon, so a clock change on the way does not move the date.
  return new Date(at.getFullYear(), at.getMonth(), at.getDate() + validDays, 12);
}
