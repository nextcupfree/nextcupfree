// Personal offers (docs/protocol.md «Персональные предложения», ADR-0020): created with the notification
// that tells about them, used by a staff accrual before the deadline.
import type { App } from "../app.ts";
import { type OfferTerms, offerDeadline, validateOffer, withOfferLine } from "../models/offer.ts";
import { invalid } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { CustomerRec, OfferRec, OperationRec, ProgramRec, S } from "../store/store.ts";
import { type Bonus, writeBonus } from "./bonuses.ts";
import { businessLocale } from "./locales.ts";

const log = logger("offers");

/** Checks the offer of a Broadcast; `active` also needs the program on (`broadcast.send`). */
export function checkBroadcastOffer(app: App, businessId: string, offer: S["BroadcastOffer"], active = false): void {
  const program = app.store.programs.get(offer.programId);
  if (!program || program.businessId !== businessId) throw invalid("offer.programId", "programId must be a program of the business");
  if (active && !program.active) throw invalid("offer.programId", "the program of the offer is turned off");
  validateOffer(program, offer, "offer");
}

/** An offer about to be sent: its deadline and the notification body with the line about it. */
export function prepareOffer(app: App, businessId: string, terms: OfferTerms, body: string, timeZone: string): { expiresAt: number; body: string } {
  const expiresAt = offerDeadline(app.clock.now(), timeZone, terms.validDays);
  return { expiresAt, body: withOfferLine(businessLocale(app, businessId, "offer"), body, terms.amount, expiresAt, timeZone) };
}

/** Stores the offer of a sent notification; a Customer has at most one offer of a Broadcast. */
export function createOffer(app: App, input: Omit<OfferRec, "id" | "createdAt">): void {
  if (input.broadcastId !== undefined && offersOf(app, input.customerId).some((o) => o.broadcastId === input.broadcastId)) {
    log.debug("offer left out: one per broadcast", { broadcastId: input.broadcastId });
    return;
  }
  const rec: OfferRec = { ...input, id: newId("ofr"), createdAt: app.clock.now() };
  app.store.offers.set(rec.id, rec);
  log.debug("offer created", { id: rec.id, amount: rec.amount, expiresAt: rec.expiresAt });
}

const offersOf = (app: App, customerId: string) => [...app.store.offers.values()].filter((o) => o.customerId === customerId);

/** Open offers of a Customer in active programs, the earliest deadline first. */
function openOffers(app: App, customerId: string): OfferRec[] {
  const now = app.clock.now();
  return offersOf(app, customerId)
    .filter((o) => o.givenAt === undefined && o.expiresAt > now && app.store.programs.get(o.programId)?.active === true)
    .sort((a, b) => a.expiresAt - b.expiresAt || (a.id < b.id ? -1 : 1));
}

/** `Customer.offers`, absent without any. */
export function customerOffers(app: App, c: CustomerRec): { offers?: S["PersonalOffer"][] } {
  const open = openOffers(app, c.id);
  if (open.length === 0) return {};
  return { offers: open.map((o) => ({ id: o.id, programId: o.programId, counter: o.counter, amount: o.amount, expiresAt: new Date(o.expiresAt).toISOString() })) };
}

/** The bonus of one open offer with a staff accrual; an offer with no room or no counter is passed over and stays. */
export function offerBonusOf(app: App, program: ProgramRec, customer: CustomerRec, accrual: OperationRec): Bonus | undefined {
  const by = { ...(accrual.staffId ? { staffId: accrual.staffId } : {}), ...(accrual.registerId ? { registerId: accrual.registerId } : {}) };
  for (const o of openOffers(app, customer.id)) {
    if (o.programId !== program.id) continue;
    const bonus = writeBonus(app, program, customer, o.counter, "offer", o.amount, by);
    if (!bonus) {
      log.debug("offer waits: no room or no counter", { id: o.id });
      continue;
    }
    o.givenAt = app.clock.now();
    log.info("offer given", { id: o.id, amount: bonus.op.amount });
    return bonus;
  }
  return undefined;
}

/** A recovery merge: offers follow the surviving Customer; of two offers of one Broadcast the survivor's stays. */
export function moveOffers(app: App, fromCustomerId: string, toCustomerId: string): void {
  const kept = new Set(offersOf(app, toCustomerId).flatMap((o) => (o.broadcastId === undefined ? [] : [o.broadcastId])));
  for (const o of offersOf(app, fromCustomerId)) {
    if (o.broadcastId !== undefined && kept.has(o.broadcastId)) app.store.offers.delete(o.id);
    else o.customerId = toCustomerId;
  }
}

/** `DELETE /guest`: offers of these Customers are deleted. */
export function deleteOffersOf(app: App, customerIds: ReadonlySet<string>): void {
  for (const [id, o] of app.store.offers) if (customerIds.has(o.customerId)) app.store.offers.delete(id);
}
