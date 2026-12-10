// Partners (docs/protocol.md «Партнёры», ADR-0015): Partner invites, the `partner` kind seen from either side,
// offers on guest cards, joining a partner and the Partner bonus with the first staff accrual. Only counts cross
// businesses. Tokens and offer texts are never logged.
import { createHash } from "node:crypto";
import type { App } from "../app.ts";
import {
  acceptRefusal,
  countJoin,
  guestBonus,
  inviteExpiresAt,
  inviteOpen,
  joinOutcome,
  mergePartnerState,
  partnersQuota,
  pendingBonus,
  settleAccrual,
  sidesOf,
  validateOffer,
  type ProgramLookup,
} from "../models/partner.ts";
import { effectivePlan, quotaOf } from "../models/plan.ts";
import { Failure, invalid, notFound } from "../platform/errors.ts";
import type { Reply } from "../platform/http.ts";
import { newId, newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { BusinessRec, CustomerRec, OperationRec, PartnerInviteRec, PartnerOfferRec, PartnershipRec, ProgramRec, S } from "../store/store.ts";
import type { GuestCaller, StaffCaller } from "./access.ts";
import { type Bonus, writeBonus } from "./bonuses.ts";
import { createPartnerCustomer } from "./customers.ts";
import { cards, publicBusiness } from "./views.ts";

const log = logger("partners");
const iso = (ms: number) => new Date(ms).toISOString();
const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** Counters and rewards of an active program of a business. */
const programsOf =
  (app: App, businessId: string): ProgramLookup =>
  (programId) => {
    const p = app.store.programs.get(programId);
    return p && p.businessId === businessId && p.active ? p : undefined;
  };

/** Partnerships of a business, oldest first. */
export function partnershipsOf(app: App, businessId: string): PartnershipRec[] {
  return [...app.store.partnerships.values()].filter((p) => sidesOf(p, businessId) !== undefined).sort((a, b) => a.createdAt - b.createdAt);
}

function businessOf(app: App, id: string): BusinessRec {
  const b = app.store.businesses.get(id);
  if (!b) throw new Error(`partnership with unknown business ${id}`);
  return b;
}

function publicOffer(app: App, businessId: string, offer: PartnerOfferRec): S["PublicPartnerOffer"] {
  const out: S["PublicPartnerOffer"] = { text: offer.text };
  if (offer.address !== undefined) out.address = offer.address;
  const bonus = guestBonus(offer, programsOf(app, businessId));
  if (bonus) out.bonus = bonus;
  return out;
}

/** The `partner` entity seen from `businessId`. */
export function partnerView(app: App, p: PartnershipRec, businessId: string): S["Partner"] {
  const sides = sidesOf(p, businessId);
  if (!sides) throw new Error(`business ${businessId} is not a side of ${p.id}`);
  const { mine, theirs } = sides;
  const out: S["Partner"] = {
    id: p.id,
    business: publicBusiness(businessOf(app, theirs.businessId), app.clock.now()),
    stats: { joined: mine.joined, firstPurchases: mine.firstPurchases },
    sent: theirs.joined,
    createdAt: iso(p.createdAt),
  };
  if (mine.offer) out.myOffer = structuredClone(mine.offer);
  if (theirs.offer) out.theirOffer = publicOffer(app, theirs.businessId, theirs.offer);
  return out;
}

/** Issues a token for `rec` (only its hash is stored) and answers with the invite. */
function inviteAnswer(app: App, rec: PartnerInviteRec): S["PartnerInvite"] {
  const token = newToken(24);
  rec.tokenHash = hashOf(token);
  return { url: `${app.config.adminAppUrl}/partners/accept?token=${token}`, token, expiresAt: iso(rec.expiresAt) };
}

/**
 * `partnerInvite.create`: a new invite replaces the open one of the business. A replay with the same
 * Idempotency-Key keeps the invite and its `expiresAt` and rotates the token (only hashes are kept); if the
 * invite was accepted, has expired or was replaced, the replay issues a new invite.
 */
export function createInvite(app: App, caller: StaffCaller): Reply {
  const businessId = caller.business.id;
  const issue = (): PartnerInviteRec => {
    const replaced = app.store.partnerInvites.has(businessId);
    const rec: PartnerInviteRec = { businessId, tokenHash: "", expiresAt: inviteExpiresAt(app.clock.now()) };
    app.store.partnerInvites.set(businessId, rec);
    log.debug("invite created", { businessId, replaced });
    return rec;
  };
  let rec = issue();
  const answer = (): Reply => ({ status: 200, body: inviteAnswer(app, rec), replay });
  const replay = (): Reply => {
    const live = app.store.partnerInvites.get(businessId) === rec && inviteOpen(rec, app.clock.now());
    log.debug("invite replay", { businessId, branch: live ? "rotated" : "reissued" });
    if (!live) rec = issue();
    return answer();
  };
  return answer();
}

/** The open invite of a token, if any. */
function openInvite(app: App, token: string) {
  const hash = hashOf(token);
  for (const invite of app.store.partnerInvites.values()) {
    if (invite.tokenHash === hash) return inviteOpen(invite, app.clock.now()) ? invite : undefined;
  }
  return undefined;
}

/** `GET /partner-invites/{token}`: the inviting business; NOT_FOUND unless the invite is open. */
export function previewInvite(app: App, _caller: StaffCaller, token: string): S["PartnerInvitePreview"] {
  const invite = openInvite(app, token);
  if (!invite) throw notFound("partner invite");
  return { business: publicBusiness(businessOf(app, invite.businessId), app.clock.now()), expiresAt: iso(invite.expiresAt) };
}

const pairOf = (app: App, x: string, y: string) => partnershipsOf(app, x).find((p) => sidesOf(p, y) !== undefined);

function quotaUse(app: App, business: BusinessRec) {
  return { count: partnershipsOf(app, business.id).length, limit: quotaOf(effectivePlan(business, app.clock.now()), partnersQuota) };
}

/** `partnerInvite.accept`: refusals in the protocol order; the invite is used only on success. */
export function acceptInvite(app: App, caller: StaffCaller, token: string): S["Partner"] {
  const invite = openInvite(app, token);
  const inviter = invite && app.store.businesses.get(invite.businessId);
  try {
    acceptRefusal({
      inviteOpen: inviter !== undefined,
      own: inviter?.id === caller.business.id,
      exists: inviter !== undefined && pairOf(app, inviter.id, caller.business.id) !== undefined,
      mine: quotaUse(app, caller.business),
      theirs: inviter ? quotaUse(app, inviter) : { count: 0 },
    });
  } catch (err) {
    if (err instanceof Failure) log.debug("invite refused", { businessId: caller.business.id, code: err.code, reason: err.details["reason"], side: err.details["side"] });
    throw err;
  }
  if (!inviter) throw notFound("partner invite");
  app.store.partnerInvites.delete(inviter.id);
  const rec: PartnershipRec = {
    id: newId("prt"),
    sides: [
      { businessId: inviter.id, joined: 0, firstPurchases: 0 },
      { businessId: caller.business.id, joined: 0, firstPurchases: 0 },
    ],
    createdAt: app.clock.now(),
  };
  app.store.partnerships.set(rec.id, rec);
  log.debug("invite accepted", { partnerId: rec.id, inviter: inviter.id, acceptor: caller.business.id });
  return partnerView(app, rec, caller.business.id);
}

/** `PATCH /entities/partner/{id}` `{ myOffer }`: replaces or removes the offer of the caller's business. */
export function updatePartner(app: App, caller: StaffCaller, id: string, patch: S["PartnerPatch"]): void {
  const p = app.store.partnerships.get(id);
  const sides = p && sidesOf(p, caller.business.id);
  if (!sides) throw notFound("partner");
  if (patch.myOffer === null) {
    delete sides.mine.offer;
    log.debug("offer removed", { partnerId: id, businessId: caller.business.id });
    return;
  }
  sides.mine.offer = validateOffer(patch.myOffer, programsOf(app, caller.business.id));
  log.debug("offer set", { partnerId: id, businessId: caller.business.id, bonus: sides.mine.offer.bonus?.amount });
}

/** `DELETE /entities/partner/{id}`: ends the Partnership for both sides; pending bonuses stay with their Customers. */
export function endPartnership(app: App, caller: StaffCaller, id: string): void {
  app.store.partnerships.delete(id);
  log.info("partnership ended", { partnerId: id, by: caller.business.id });
}

/** `GuestCard.partnerOffers` of a Customer: the offers of the business's partners, oldest Partnership first. */
export function guestPartnerOffers(app: App, customer: CustomerRec): S["GuestPartnerOffer"][] {
  const out: S["GuestPartnerOffer"][] = [];
  for (const p of partnershipsOf(app, customer.businessId)) {
    const theirs = sidesOf(p, customer.businessId)?.theirs;
    if (!theirs?.offer) continue;
    const offer: S["GuestPartnerOffer"] = {
      partnerId: p.id,
      business: publicBusiness(businessOf(app, theirs.businessId), app.clock.now()),
      text: theirs.offer.text,
      hasCard: app.store.customerOf(customer.guestId, theirs.businessId) !== undefined,
    };
    if (theirs.offer.address !== undefined) offer.address = theirs.offer.address;
    const bonus = guestBonus(theirs.offer, programsOf(app, theirs.businessId));
    if (bonus) offer.bonus = bonus;
    out.push(offer);
  }
  return out;
}

/** `joinPartner`: a card at the partner by the guest's own tap; refusals in the protocol order. */
export function joinPartner(app: App, caller: GuestCaller, partnerId: string, input: S["PartnerJoinInput"], ip: string): S["PartnerJoined"] {
  app.limiters.partnerJoin.hit(ip, app.clock.now());
  const customer = app.store.customers.get(input.customerId);
  const owned = customer !== undefined && customer.guestId === caller.guest.id;
  const p = app.store.partnerships.get(partnerId);
  const sides = owned && p ? sidesOf(p, customer.businessId) : undefined;
  const theirs = sides?.theirs;
  const outcome = joinOutcome({
    customerOwned: owned,
    side: sides !== undefined,
    partnerHasOffer: theirs?.offer !== undefined,
    hasCardAtPartner: theirs !== undefined && app.store.customerOf(caller.guest.id, theirs.businessId) !== undefined,
  });
  if (outcome === "notFound") {
    log.debug("join refused", { partnerId, reason: "customer" });
    throw notFound("customer");
  }
  if (outcome === "unknown" || !p || !theirs?.offer) {
    log.debug("join refused", { partnerId, reason: "unknown" });
    throw invalid("partnerId", "unknown partnership or no partner offer", { reason: "unknown" });
  }
  if (outcome === "created") {
    const partner = businessOf(app, theirs.businessId);
    const created = createPartnerCustomer(app, caller.guest.id, partner);
    created.partnerId = p.id;
    const bonus = pendingBonus(theirs.offer, programsOf(app, partner.id));
    if (bonus) created.partnerBonus = bonus;
    countJoin(p, partner.id);
    log.debug("join", { partnerId: p.id, result: "created", customerId: created.id, bonus: bonus?.amount });
  } else log.debug("join", { partnerId: p.id, result: "existing" });
  return { businessId: theirs.businessId, ...cards(app, caller.guest.id) };
}

/**
 * Inside a staff accrual (after the referral bonus): counts the first purchase of a Customer who came through a
 * Partnership and writes the pending Partner bonus with the first accrual in its program. The bonus closes even
 * when no room is left.
 */
export function partnerBonusesOf(app: App, program: ProgramRec, customer: CustomerRec, accrual: OperationRec): Bonus[] {
  if (customer.partnerId === undefined && !customer.partnerBonus) return [];
  const partnership = customer.partnerId === undefined ? undefined : app.store.partnerships.get(customer.partnerId);
  const state = {
    ...(customer.partnerId !== undefined ? { partnerId: customer.partnerId } : {}),
    ...(customer.partnerBonus ? { partnerBonus: customer.partnerBonus } : {}),
  };
  const settled = settleAccrual(state, program.id, partnership !== undefined);
  delete customer.partnerId;
  if (settled.state.partnerBonus) customer.partnerBonus = settled.state.partnerBonus;
  else delete customer.partnerBonus;
  if (settled.firstPurchase && partnership) {
    const mine = sidesOf(partnership, customer.businessId)?.mine;
    if (mine) mine.firstPurchases++;
    log.debug("first purchase", { partnerId: partnership.id, customerId: customer.id });
  }
  if (!settled.bonus) return [];
  const by = { ...(accrual.staffId ? { staffId: accrual.staffId } : {}), ...(accrual.registerId ? { registerId: accrual.registerId } : {}) };
  const bonus = writeBonus(app, program, customer, settled.bonus.counter, "partner", settled.bonus.amount, by);
  if (bonus) log.debug("bonus written", { customerId: customer.id, programId: program.id, amount: bonus.op.amount });
  else log.debug("bonus skipped", { customerId: customer.id, programId: program.id, reason: "noRoom" });
  return bonus ? [bonus] : [];
}

/** A recovery merge of two Customers of one business: only the older card's partner state stays (ADR-0015). */
export function mergePartner(from: CustomerRec, to: CustomerRec): void {
  const kept = mergePartnerState(to, from);
  const ended = (from.partnerBonus !== undefined || to.partnerBonus !== undefined) && kept.partnerBonus === undefined;
  if (kept.partnerId !== undefined) to.partnerId = kept.partnerId;
  else delete to.partnerId;
  if (kept.partnerBonus) to.partnerBonus = kept.partnerBonus;
  else delete to.partnerBonus;
  if (ended) log.debug("bonus skipped", { customerId: to.id, reason: "merged" });
}
