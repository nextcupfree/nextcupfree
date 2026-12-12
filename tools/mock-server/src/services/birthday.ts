// Birthday (docs/protocol.md «День рождения», ADR-0013): the guest's date with consent, the bonus status,
// the bonus with a staff accrual. The date itself is never logged.
import type { App } from "../app.ts";
import { type BirthdayStatus, birthdayAccrues, birthdayBonusAmount, birthdayMode, birthdayStatus, birthdayWindow, changeBirthday, changeMs, checkBirthdayDate } from "../models/birthday.ts";
import { birthdayFeature, effectivePlan, hasFeature } from "../models/plan.ts";
import { featureNotInPlan, invalid, notFound } from "../platform/errors.ts";
import { logger } from "../platform/log.ts";
import type { BusinessRec, CustomerRec, OperationRec, ProgramRec, S } from "../store/store.ts";
import type { GuestCaller } from "./access.ts";
import { type Bonus, writeBonus } from "./bonuses.ts";
import { timeZoneOf } from "./broadcasts.ts";

const log = logger("birthday");
const iso = (ms: number) => new Date(ms).toISOString();

const hasBirthday = (app: App, businessId: string): boolean => {
  const b = app.store.businesses.get(businessId);
  return b !== undefined && hasFeature(effectivePlan(b, app.clock.now()), birthdayFeature);
};

function ownCustomer(app: App, caller: GuestCaller, customerId: string): CustomerRec {
  const customer = app.store.customers.get(customerId);
  if (!customer || customer.guestId !== caller.guest.id) throw notFound("customer");
  return customer;
}

/** The guest's own date as `GuestCard.birthday`; undefined without a date. */
export function guestBirthday(c: CustomerRec): S["GuestBirthday"] | undefined {
  if (!c.birthday || c.birthdaySetAt === undefined) return undefined;
  return { month: c.birthday.month, day: c.birthday.day, setAt: iso(c.birthdaySetAt), changeableAt: iso(c.birthdaySetAt + changeMs) };
}

/** `setBirthday`: stores the day and month with consent; another date only once in 365 days. */
export function setBirthday(app: App, caller: GuestCaller, customerId: string, input: S["BirthdayInput"]): S["GuestBirthday"] {
  const customer = ownCustomer(app, caller, customerId);
  const refuse = (result: string) => log.debug("birthday refused", { businessId: customer.businessId, result });
  if (!hasBirthday(app, customer.businessId)) {
    refuse("feature");
    throw featureNotInPlan(birthdayFeature);
  }
  if (!app.store.activePrograms(customer.businessId).some((p) => p.birthday !== undefined)) {
    refuse("program");
    throw invalid("customerId", "no active program of the business has birthday", { reason: "noBirthdayProgram" });
  }
  checkBirthdayDate(input.month, input.day);
  if (input.consent.textVersion.trim() === "") throw invalid("consent", "the consent to process the birthday is required");
  const now = app.clock.now();
  let result: ReturnType<typeof changeBirthday>;
  try {
    result = changeBirthday({ current: customer.birthday, setAt: customer.birthdaySetAt, next: input, now });
  } catch (err) {
    refuse("recent");
    log.warn("birthday change refused within a year", { customerId: customer.id });
    throw err;
  }
  if (result !== "unchanged") {
    customer.birthday = { month: input.month, day: input.day, consent: { textVersion: input.consent.textVersion, at: now } };
    customer.birthdaySetAt = now;
  }
  log.debug("birthday stored", { businessId: customer.businessId, customerId: customer.id, result });
  const out = guestBirthday(customer);
  if (!out) throw new Error("birthday not stored");
  return out;
}

/** `deleteBirthday`: deletes the date and the consent; the time of the last change stays. */
export function deleteBirthday(app: App, caller: GuestCaller, customerId: string): void {
  const customer = ownCustomer(app, caller, customerId);
  const had = customer.birthday !== undefined;
  delete customer.birthday;
  log.debug("birthday deleted", { businessId: customer.businessId, customerId: customer.id, had });
}

/** The status of the birthday bonus in a program now; undefined outside the window or without a date. */
export function birthdayStatusOf(app: App, c: CustomerRec, p: ProgramRec, timeZone = timeZoneOf(app, c.id)): BirthdayStatus | undefined {
  if (!c.birthday || !p.birthday || c.birthdaySetAt === undefined) return undefined;
  const window = birthdayWindow(c.birthday, p.birthday.windowDays, app.clock.now(), timeZone);
  if (!window) return undefined;
  const isGift = (o: OperationRec) => o.kind === "birthday" && o.customerId === c.id && o.programId === p.id && o.createdAt >= window.start;
  const given = birthdayAccrues(p.birthday) && [...app.store.operations.values()].some(isGift);
  return birthdayStatus({ setAt: c.birthdaySetAt, windowStart: window.start, given });
}

/** `Customer.birthdayBonus` while the plan has `birthday`; staff never see `early`. */
export function customerBirthdayBonus(app: App, c: CustomerRec, forGuest: boolean): { birthdayBonus?: S["CustomerBirthdayBonus"] } {
  if (!c.birthday || !hasBirthday(app, c.businessId)) return {};
  const out: S["CustomerBirthdayBonus"] = {};
  for (const p of app.store.activePrograms(c.businessId)) {
    const status = birthdayStatusOf(app, c, p);
    if (status && (forGuest || status !== "early")) out[p.id] = status;
  }
  return Object.keys(out).length ? { birthdayBonus: out } : {};
}

/** After the `accrual` is written: the birthday bonus when the plan has `birthday` and the status is `available`. */
export function birthdayBonusOf(app: App, business: BusinessRec, program: ProgramRec, customer: CustomerRec, accrual: OperationRec, timeZone: string): Bonus | undefined {
  if (!program.birthday || !customer.birthday) return undefined;
  if (!hasBirthday(app, business.id)) {
    log.debug("no birthday bonus: plan without birthday", { programId: program.id });
    return undefined;
  }
  const status = birthdayStatusOf(app, customer, program, timeZone);
  const mode = birthdayMode(program.birthday);
  const bonus = birthdayBonusAmount(program.birthday, accrual);
  log.debug("birthday", { programId: program.id, status: status ?? "outside", mode, bonus: status === "available" ? bonus.amount : 0 });
  if (status !== "available" || bonus.amount <= 0) return undefined;
  const by = { ...(accrual.staffId ? { staffId: accrual.staffId } : {}), ...(accrual.registerId ? { registerId: accrual.registerId } : {}) };
  return writeBonus(app, program, customer, bonus.counter, "birthday", bonus.amount, by);
}

/** Recovery merge: the surviving Customer keeps its date, or takes the merged one's with its time and consent. */
export function mergeBirthday(from: CustomerRec, into: CustomerRec): void {
  if (into.birthday || !from.birthday) return;
  into.birthday = from.birthday;
  if (from.birthdaySetAt !== undefined) into.birthdaySetAt = from.birthdaySetAt;
}
