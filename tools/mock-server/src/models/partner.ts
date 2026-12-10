// Partners (docs/protocol.md «Партнёры», ADR-0015): offer checks, the invite lifetime, the accept refusal order,
// join outcomes, the pending Partner bonus and what a recovery merge keeps. Offer texts are never logged.
import { Failure, invalid } from "../platform/errors.ts";
import type { PartnerOfferRec, PartnershipRec, PartnerSideRec, S } from "../store/store.ts";
import { cheapestReward } from "./program.ts";

/** A Partner invite works for 7 days (24 h each). */
export const inviteTtlMs = 7 * 86_400_000;
export const partnersQuota = "partners.max";

/** Counters and rewards of an active program of the business, or undefined. */
export type ProgramInfo = { counters: Record<string, S["CounterConfig"]>; rewards: S["Reward"][] };
export type ProgramLookup = (programId: string) => ProgramInfo | undefined;

const control = /[\u0000-\u001F\u007F]/;

function cleanText(value: string, field: string): string {
  if (control.test(value)) throw invalid(field, "control characters are not allowed");
  const trimmed = value.trim();
  if (trimmed === "") throw invalid(field, "must not be empty");
  return trimmed;
}

/**
 * `PATCH { myOffer }` of the `partner` kind (after the schema check): trims the texts, checks the bonus
 * program and counter, and keeps welcome + bonus below the cheapest reward of the counter (ADR-0012 item 4).
 */
export function validateOffer(offer: NonNullable<S["PartnerPatch"]["myOffer"]>, programs: ProgramLookup): PartnerOfferRec {
  const out: PartnerOfferRec = { text: cleanText(offer.text, "myOffer.text") };
  if (offer.address !== undefined) out.address = cleanText(offer.address, "myOffer.address");
  const bonus = offer.bonus;
  if (bonus) {
    const program = programs(bonus.programId);
    if (!program) throw invalid("myOffer.bonus.programId", "not an active program of the business");
    const counter = program.counters[bonus.counter];
    if (!counter) throw invalid("myOffer.bonus.counter", `unknown counter ${bonus.counter}`);
    const cheapest = cheapestReward(program.rewards, bonus.counter);
    if (cheapest !== undefined && (counter.welcome ?? 0) + bonus.amount >= cheapest) {
      throw invalid("myOffer.bonus.amount", `welcome + amount must be less than the cheapest reward (${cheapest})`, { reason: "tooLarge" });
    }
    out.bonus = { programId: bonus.programId, counter: bonus.counter, amount: bonus.amount };
  }
  return out;
}

export function inviteExpiresAt(now: number): number {
  return now + inviteTtlMs;
}

/** An invite that exists and has not expired (a used or replaced invite is deleted). */
export function inviteOpen(invite: { expiresAt: number } | undefined, now: number): boolean {
  return invite !== undefined && now < invite.expiresAt;
}

export type QuotaUse = { count: number; limit?: number | undefined };
export type AcceptInput = { inviteOpen: boolean; own: boolean; exists: boolean; mine: QuotaUse; theirs: QuotaUse };

const full = (q: QuotaUse) => q.limit !== undefined && q.count >= q.limit;
const tokenRefused = (reason: "unknown" | "own" | "exists") => invalid("token", `the partner invite is refused: ${reason}`, { reason });

/** `partnerInvite.accept` refusals in the protocol order; returns when the Partnership may start. */
export function acceptRefusal(i: AcceptInput): void {
  if (!i.inviteOpen) throw tokenRefused("unknown");
  if (i.own) throw tokenRefused("own");
  if (i.exists) throw tokenRefused("exists");
  if (full(i.mine)) throw new Failure("QUOTA_EXCEEDED", `quota ${partnersQuota} exceeded`, { quota: partnersQuota, limit: i.mine.limit });
  // The partner's plan is not disclosed: no limit.
  if (full(i.theirs)) throw new Failure("QUOTA_EXCEEDED", `quota ${partnersQuota} of the partner exceeded`, { quota: partnersQuota, side: "partner" });
}

/** The Partnership seen from a business: its own side and the partner's; undefined when it is not a side. */
export function sidesOf(p: PartnershipRec, businessId: string): { mine: PartnerSideRec; theirs: PartnerSideRec } | undefined {
  const [first, second] = p.sides;
  if (first.businessId === businessId) return { mine: first, theirs: second };
  if (second.businessId === businessId) return { mine: second, theirs: first };
  return undefined;
}

/** A guest came to `businessId` through the Partnership: its `stats.joined`, the other side's `sent`. */
export function countJoin(p: PartnershipRec, businessId: string): void {
  const sides = sidesOf(p, businessId);
  if (sides) sides.mine.joined++;
}

export type JoinInput = {
  /** The Customer exists and belongs to the guest. */
  customerOwned: boolean;
  /** The Partnership exists and the Customer's business is a side of it. */
  side: boolean;
  /** The other side has an offer. */
  partnerHasOffer: boolean;
  /** The guest already has a Customer at the other side. */
  hasCardAtPartner: boolean;
};
export type JoinOutcome = "notFound" | "unknown" | "existing" | "created";

/** `joinPartner`: the refusals in the protocol order, then a new or an existing card. */
export function joinOutcome(i: JoinInput): JoinOutcome {
  if (!i.customerOwned) return "notFound";
  if (!i.side || !i.partnerHasOffer) return "unknown";
  return i.hasCardAtPartner ? "existing" : "created";
}

/** The bonus of an offer while its program is active and has the counter; otherwise the offer works without one. */
function liveBonus(offer: PartnerOfferRec, programs: ProgramLookup): S["PartnerOfferBonus"] | undefined {
  const b = offer.bonus;
  if (!b) return undefined;
  const program = programs(b.programId);
  return program?.counters[b.counter] ? b : undefined;
}

/** The pending Partner bonus stored on a Customer created by a join: a copy of the live bonus. */
export function pendingBonus(offer: PartnerOfferRec, programs: ProgramLookup): S["PartnerOfferBonus"] | undefined {
  const b = liveBonus(offer, programs);
  return b ? { ...b } : undefined;
}

/** The bonus size as the guest and the other business see it, without the program id. */
export function guestBonus(offer: PartnerOfferRec, programs: ProgramLookup): { amount: number; counter: string } | undefined {
  const b = liveBonus(offer, programs);
  return b ? { amount: b.amount, counter: b.counter } : undefined;
}

export type PartnerState = { partnerId?: string; partnerBonus?: S["PartnerOfferBonus"] };
export type Settlement = { state: PartnerState; firstPurchase?: string; bonus?: S["PartnerOfferBonus"] };

/**
 * A staff accrual in `programId` of a Customer: the first one counts a first purchase of its Partnership
 * (if it still exists); the first one in the bonus program gives the pending bonus once.
 */
export function settleAccrual(state: PartnerState, programId: string, partnershipAlive: boolean): Settlement {
  const out: Settlement = { state: {} };
  if (state.partnerId !== undefined && partnershipAlive) out.firstPurchase = state.partnerId;
  const pending = state.partnerBonus;
  if (pending && pending.programId === programId) out.bonus = pending;
  else if (pending) out.state.partnerBonus = pending;
  return out;
}

/**
 * A recovery merge of two Customers of one business: the guest was not new to the business when the newer
 * card was made, so only the older card's partner state stays with the survivor.
 */
export function mergePartnerState(survivor: PartnerState & { createdAt: number }, merged: PartnerState & { createdAt: number }): PartnerState {
  const older = merged.createdAt < survivor.createdAt ? merged : survivor;
  const out: PartnerState = {};
  if (older.partnerId !== undefined) out.partnerId = older.partnerId;
  if (older.partnerBonus) out.partnerBonus = older.partnerBonus;
  return out;
}
