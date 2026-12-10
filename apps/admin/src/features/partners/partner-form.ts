// The Partner offer form: conversion to and from the protocol, client checks and server field paths
// (docs/protocol.md, «Партнёры»).
import type { PartnerOffer, ProgramEntity } from "../../shared/types.ts";

export const textMax = 140;
export const addressMax = 120;
export const maxAmount = 1000;

export type OfferForm = { text: string; address: string; bonus: boolean; programId: string; counter: string; amount: number | undefined };

/** Counters of a program, in the program's order. */
export const countersOf = (program: ProgramEntity | undefined): string[] => (program ? Object.keys(program.counters) : []);

export function offerFormOf(offer: PartnerOffer | undefined, programs: readonly ProgramEntity[]): OfferForm {
  const first = programs[0];
  const bonus = offer?.bonus;
  return {
    text: offer?.text ?? "",
    address: offer?.address ?? "",
    bonus: bonus !== undefined,
    programId: bonus?.programId ?? first?.id ?? "",
    counter: bonus?.counter ?? countersOf(first)[0] ?? "",
    amount: bonus?.amount ?? 1,
  };
}

/** The `myOffer` of `PATCH /entities/partner/{id}`; call only for a form without errors. */
export function offerInput(form: OfferForm): PartnerOffer {
  const address = form.address.trim();
  return {
    text: form.text.trim(),
    ...(address !== "" ? { address } : {}),
    ...(form.bonus ? { bonus: { programId: form.programId, counter: form.counter, amount: form.amount ?? 0 } } : {}),
  };
}

/** The cheapest Reward of a counter, if it has Rewards. */
export function cheapestReward(program: Pick<ProgramEntity, "rewards">, counter: string): number | undefined {
  const costs = program.rewards.filter((r) => r.counter === counter).map((r) => r.cost);
  return costs.length > 0 ? Math.min(...costs) : undefined;
}

export type OfferErrors = { text?: "required"; program?: "missing"; amount?: "range" | "tooLarge" };

/**
 * A text is required; a bonus is 1–1000 and, with the counter's welcome Stamps, must stay below the
 * cheapest Reward (the server's rule, like the friend's bonus of a referral).
 */
export function checkOffer(form: OfferForm, programs: readonly ProgramEntity[]): OfferErrors {
  const errors: OfferErrors = {};
  if (form.text.trim() === "") errors.text = "required";
  if (!form.bonus) return errors;
  const amount = form.amount;
  if (amount === undefined || !Number.isInteger(amount) || amount < 1 || amount > maxAmount) {
    errors.amount = "range";
    return errors;
  }
  const program = programs.find((p) => p.id === form.programId);
  if (!program) errors.program = "missing";
  const cheapest = program ? cheapestReward(program, form.counter) : undefined;
  const welcome = program?.counters[form.counter]?.welcome ?? 0;
  if (cheapest !== undefined && welcome + amount >= cheapest) errors.amount = "tooLarge";
  return errors;
}

export const isValid = (e: OfferErrors) => e.text === undefined && e.program === undefined && e.amount === undefined;

/** A form field a refusal's `details.field` names (`myOffer.text`, `myOffer.bonus.amount`, …). */
export type OfferField = "text" | "address" | "programId" | "counter" | "amount";

export function offerField(path: string | undefined): OfferField | undefined {
  const match = /^myOffer\.(text|address|bonus\.(programId|counter|amount))$/.exec(path ?? "");
  if (!match) return undefined;
  return (match[2] ?? match[1]) as OfferField;
}
