// Referrals (docs/protocol.md «Приглашение друга»): the Referral link, accepting it and the bonuses with
// the friend's first staff accrual. Codes are never logged.
import type { App } from "../app.ts";
import { effectivePlan, hasFeature, referralsFeature } from "../models/plan.ts";
import { newReferralCode, referralRewardedTexts, settleReferral } from "../models/referral.ts";
import { Failure, featureNotInPlan, invalid, notFound } from "../platform/errors.ts";
import type { Reply } from "../platform/http.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import { recordNotification } from "../push/outbox.ts";
import type { BusinessRec, CustomerRec, DeviceRec, ProgramRec, ReferralRec, S } from "../store/store.ts";
import type { GuestCaller } from "./access.ts";
import { type Bonus, writeBonus } from "./bonuses.ts";
import { createClaimCustomer } from "./customers.ts";
import { businessLocale } from "./locales.ts";
import { newGuestDevice } from "./scan.ts";
import { cards, hasPushSubscription, pendingReferralOf } from "./views.ts";

const log = logger("referrals");
const windowMs = 30 * 86_400_000;

const hasReferrals = (app: App, b: BusinessRec) => hasFeature(effectivePlan(b, app.clock.now()), referralsFeature);
const referralPrograms = (app: App, businessId: string) => app.store.activePrograms(businessId).filter((p) => p.referral !== undefined);

/** `createReferralLink`: the stable link of the guest's Customer. */
export function referralLink(app: App, caller: GuestCaller, customerId: string): S["ReferralLink"] {
  const customer = app.store.customers.get(customerId);
  if (!customer || customer.guestId !== caller.guest.id) throw notFound("customer");
  const business = app.store.businesses.get(customer.businessId);
  if (!business) throw notFound("customer");
  if (!hasReferrals(app, business)) throw featureNotInPlan(referralsFeature);
  if (referralPrograms(app, business.id).length === 0) {
    throw invalid("customerId", "no active program of the business has referral", { reason: "noReferralProgram" });
  }
  if (customer.referralCode === undefined) {
    let code = newReferralCode();
    while (customerByCode(app, code)) code = newReferralCode();
    customer.referralCode = code;
    log.debug("referral link created", { customerId: customer.id });
  }
  const code = customer.referralCode;
  return { url: `${app.config.guestAppUrl}/invite?code=${code}`, code };
}

function customerByCode(app: App, code: string): CustomerRec | undefined {
  for (const c of app.store.customers.values()) if (c.referralCode === code) return c;
  return undefined;
}

const refused = (reason: "unknown" | "program" | "own" | "customer") => {
  log.debug("accept refused", { reason });
  if (reason === "own") log.warn("accept of the guest's own referral link");
  return new Failure("VALIDATION_FAILED", `the referral link is refused: ${reason}`, { field: "code", reason });
};

/** `acceptReferral`: a Customer for the friend with a pending referral; a refused accept creates no guest. */
export function acceptReferral(app: App, current: DeviceRec | undefined, code: string, secure: boolean): Reply {
  const referrer = customerByCode(app, code.trim().toUpperCase());
  const business = referrer && app.store.businesses.get(referrer.businessId);
  if (!referrer || !business) throw refused("unknown");
  if (!hasReferrals(app, business) || referralPrograms(app, business.id).length === 0) throw refused("program");
  if (current && current.guestId === referrer.guestId) throw refused("own");
  if (current && app.store.customerOf(current.guestId, business.id)) throw refused("customer");

  const cookies: string[] = [];
  let device = current;
  if (!device) {
    const created = newGuestDevice(app, secure);
    device = created.device;
    cookies.push(created.cookie);
  }
  const friend = createClaimCustomer(app, device.guestId, business.id);
  const rec: ReferralRec = { id: newId("ref"), businessId: business.id, friendId: friend.id, referrerId: referrer.id, status: "pending", createdAt: app.clock.now() };
  app.store.referrals.set(rec.id, rec);
  log.debug("accepted", { businessId: business.id, friendId: friend.id, referrerId: referrer.id, newGuest: current === undefined });
  return { status: 200, body: { businessId: business.id, ...cards(app, device.guestId) }, cookies };
}

/** Referral bonuses the referrer got in the rolling 30 days. */
function referrerBonuses(app: App, referrerId: string): number {
  const from = app.clock.now() - windowMs;
  let n = 0;
  for (const r of app.store.referrals.values()) if (r.referrerId === referrerId && r.status === "rewarded" && (r.settledAt ?? 0) > from) n++;
  return n;
}

/**
 * Inside the friend's first staff accrual (after it is written): settles a pending referral of this
 * Customer once. Returns the bonuses written (the friend's first).
 */
export function settleOnAccrual(app: App, business: BusinessRec, program: ProgramRec, friend: CustomerRec): Bonus[] {
  const rec = pendingReferralOf(app, friend.id);
  if (!rec) return [];
  const referral = program.referral;
  const referrer = app.store.customers.get(rec.referrerId);
  const decision = settleReferral({
    programHasReferral: referral !== undefined,
    planHasReferrals: hasReferrals(app, business),
    referrerAlive: referrer !== undefined,
    referrerBonuses30Days: referrerBonuses(app, rec.referrerId),
    maxPer30Days: referral?.maxPer30Days ?? 0,
  });
  rec.status = decision.status;
  rec.settledAt = app.clock.now();
  const out: Bonus[] = [];
  if (referral && decision.friend) {
    const bonus = writeBonus(app, program, friend, referral.counter, "referral", referral.friendBonus);
    if (bonus) out.push(bonus);
  }
  if (referral && decision.referrer && referrer) {
    const bonus = writeBonus(app, program, referrer, referral.counter, "referral", referral.referrerBonus);
    if (bonus) {
      out.push(bonus);
      notifyReferrer(app, business, referrer, bonus.op.amount);
    }
  }
  if (decision.status === "capped" && referrer) log.warn("referrer cap reached", { referrerId: referrer.id, maxPer30Days: referral?.maxPer30Days });
  log.debug("settled", {
    programId: program.id,
    friendId: friend.id,
    outcome: decision.status,
    reason: referrer === undefined && decision.status === "capped" ? "referrer_gone" : undefined,
    bonuses: out.map((b) => b.op.amount),
  });
  return out;
}

/** The Service notification `referral.rewarded` to the referrer's devices with a Push subscription. */
function notifyReferrer(app: App, business: BusinessRec, referrer: CustomerRec, amount: number): void {
  if (!hasPushSubscription(app, referrer)) {
    log.debug("referrer has no push subscription", { referrerId: referrer.id });
    return;
  }
  const { title, body } = referralRewardedTexts(businessLocale(app, business.id, "referral.rewarded"), business.name, amount);
  recordNotification(app, referrer.id, { kind: "referral.rewarded", title, body, url: `/cards/${encodeURIComponent(business.id)}`, businessId: business.id }, { businessId: business.id });
}

/** `DELETE /guest`: pending referrals of these friends end; referrers stay referenced (their bonus is skipped). */
export function forgetReferrals(app: App, customerIds: ReadonlySet<string>): void {
  for (const r of app.store.referrals.values()) {
    if (r.status === "pending" && customerIds.has(r.friendId)) {
      r.status = "void";
      r.settledAt = app.clock.now();
    }
  }
}

/** A recovery merge: a merged-away friend was not new (its referral ends); referrer pointers follow. */
export function mergeReferrals(app: App, fromCustomerId: string, toCustomerId: string): void {
  for (const r of app.store.referrals.values()) {
    if (r.friendId === fromCustomerId && r.status === "pending") {
      r.status = "void";
      r.settledAt = app.clock.now();
      log.debug("referral void by merge", { friendId: fromCustomerId });
    }
    if (r.referrerId === fromCustomerId) r.referrerId = toCustomerId;
  }
}
