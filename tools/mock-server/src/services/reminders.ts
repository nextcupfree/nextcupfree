// Reminders (docs/protocol.md, «Напоминания»): a scan finds due, fresh occasions of Push-ready
// Customers and queues one Reminder per occasion within the 24-hour spacing and the weekly
// limit; the dispatch checks the Reminder again at its delivery time (quiet hours).
import type { App } from "../app.ts";
import { deliveryTime, weekMs } from "../models/broadcast.ts";
import { birthdayWindow, earliestGreeting, greetingTexts } from "../models/birthday.ts";
import { birthdayFeature, effectivePlan, hasFeature, quotaOf, remindersFeature } from "../models/plan.ts";
import {
  balanceOccasions,
  expiringOccasions,
  expiringTexts,
  freshDays,
  occasionKind,
  type ReminderKind,
  type ReminderRule,
  reminderReward,
  reminderTexts,
  spacingMs,
  winBackDays,
} from "../models/reminder.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import { recordNotification } from "../push/outbox.ts";
import type { CustomerRec, ProgramRec, ReminderRec } from "../store/store.ts";
import { birthdayStatusOf } from "./birthday.ts";
import { businessLocale } from "./locales.ts";
import { quotaWeek, timeZoneOf } from "./broadcasts.ts";
import { remindersSince, weeklyNotifications } from "./notification-quota.ts";
import { createOffer, prepareOffer } from "./offers.ts";
import { isPushReady } from "./views.ts";

const log = logger("reminders");
const tickMs = 1000;

/** An occasion: its time `at` (part of its identity), due from `dueFrom`, stale from `staleFrom`. */
type Occasion = { programId: string; counter: string; kind: ReminderRec["kind"]; at: number; dueFrom: number; staleFrom: number };

const dayMs = 86400_000;

/** Due and stale times of an `afterDays` rule. */
function window(at: number, afterDays: number): Pick<Occasion, "dueFrom" | "staleFrom"> {
  const dueFrom = at + afterDays * dayMs;
  return { dueFrom, staleFrom: dueFrom + freshDays * dayMs };
}

const ruleOf = (kind: ReminderKind) => kind.slice("reminder.".length) as ReminderRule;

/** One Reminder per occasion; `winBack` and the birthday greeting are one per Customer, not per program. */
function keyOf(customerId: string, o: Pick<Occasion, "programId" | "counter" | "kind" | "at">): string {
  const programId = o.kind === "reminder.winBack" || o.kind === "reminder.birthday" ? "" : o.programId;
  return `${customerId}:${programId}:${o.counter}:${o.kind}:${o.at}`;
}

/** Occasions of a Customer in the active programs of its business. */
function occasionsOf(app: App, customer: CustomerRec): Occasion[] {
  const programs = app.store.activePrograms(customer.businessId);
  const out: Occasion[] = [];
  for (const p of programs) {
    const balances = customer.balances[p.id] ?? {};
    const changedAt = customer.balanceChangedAt[p.id] ?? {};
    for (const o of balanceOccasions(p, balances, changedAt)) {
      out.push({ programId: p.id, counter: o.counter, kind: `reminder.${o.kind}`, at: o.at, ...window(o.at, o.afterDays) });
    }
    for (const o of expiringOccasions(p, balances, changedAt)) {
      out.push({ programId: p.id, counter: o.counter, kind: "reminder.expiring", at: o.at, dueFrom: o.dueFrom, staleFrom: o.staleFrom });
    }
  }
  const days = winBackDays(programs);
  const winBack = programs.find((p) => p.reminders?.winBack?.afterDays === days);
  if (days !== undefined && winBack) {
    out.push({ programId: winBack.id, counter: "", kind: "reminder.winBack", at: customer.lastSeenAt, ...window(customer.lastSeenAt, days) });
  }
  return out;
}

/**
 * The birthday greeting occasion of a Customer: the window of the program whose window starts first
 * among those with the greeting on, while the bonus there would be `available` (ADR-0013).
 */
function birthdayOccasion(app: App, customer: CustomerRec, now: number): Occasion | undefined {
  if (!customer.birthday) return undefined;
  const program = earliestGreeting(app.store.activePrograms(customer.businessId));
  if (!program?.birthday) return undefined;
  const timeZone = timeZoneOf(app, customer.id);
  const window = birthdayWindow(customer.birthday, program.birthday.windowDays, now, timeZone);
  if (!window) return undefined;
  const status = birthdayStatusOf(app, customer, program, timeZone);
  if (status !== "available") {
    log.debug("no birthday greeting", { programId: program.id, reason: status ?? "outside" });
    return undefined;
  }
  return { programId: program.id, counter: "", kind: "reminder.birthday", at: window.start, dueFrom: window.start, staleFrom: window.end };
}

/** Why a Customer cannot get a Reminder now, if anything holds it. */
function holdOf(app: App, customer: CustomerRec, now: number): "spacing" | "weekly" | undefined {
  if (remindersSince(app, customer.id, now - spacingMs) > 0) return "spacing";
  const business = app.store.businesses.get(customer.businessId);
  const limit = business ? quotaOf(effectivePlan(business, now), quotaWeek) : undefined;
  if (limit !== undefined && weeklyNotifications(app, customer.id, now - weekMs) >= limit) return "weekly";
  return undefined;
}

/** Whether the effective plan of a business has `reminders` (checked on queue and on delivery). */
function remindersAllowed(app: App, businessId: string, now: number): boolean {
  return featureAllowed(app, businessId, now, remindersFeature);
}

function featureAllowed(app: App, businessId: string, now: number, feature: string): boolean {
  const business = app.store.businesses.get(businessId);
  return business !== undefined && hasFeature(effectivePlan(business, now), feature);
}

/** The plan feature a Reminder kind needs: `birthday` for the greeting, `reminders` for the rest. */
const featureOf = (kind: ReminderRec["kind"]) => (kind === "reminder.birthday" ? birthdayFeature : remindersFeature);

/** Queues a Reminder for every due, fresh occasion that has none yet and is not held. */
export function scanReminders(app: App): void {
  const now = app.clock.now();
  const allowed = new Map<string, boolean>();
  const allows = (businessId: string, feature: string) => {
    const key = `${businessId}:${feature}`;
    let ok = allowed.get(key);
    if (ok === undefined) {
      ok = featureAllowed(app, businessId, now, feature);
      allowed.set(key, ok);
    }
    return ok;
  };
  for (const customer of app.store.customers.values()) {
    if (!isPushReady(app, customer)) continue;
    const occasions = allows(customer.businessId, remindersFeature) ? occasionsOf(app, customer) : [];
    const greeting = allows(customer.businessId, birthdayFeature) ? birthdayOccasion(app, customer, now) : undefined;
    if (greeting) occasions.push(greeting);
    for (const o of occasions) {
      if (now < o.dueFrom || now >= o.staleFrom) continue;
      const key = keyOf(customer.id, o);
      if (app.store.reminders.has(key)) continue;
      const hold = holdOf(app, customer, now);
      if (hold) {
        log.debug("reminder held", { kind: o.kind, reason: hold });
        break;
      }
      const rec: ReminderRec = {
        id: newId("rmd"),
        businessId: customer.businessId,
        customerId: customer.id,
        programId: o.programId,
        counter: o.counter,
        kind: o.kind,
        occasionAt: o.at,
        queuedAt: now,
        dueAt: deliveryTime(now, timeZoneOf(app, customer.id)),
        state: "pending",
      };
      app.store.reminders.set(key, rec);
      log.debug("reminder queued", { kind: o.kind, inQuietHours: rec.dueAt > now });
    }
  }
}

/** Whether the occasion of a Reminder still holds (same balance change or the same latest Scan). */
function stillValid(app: App, r: ReminderRec, customer: CustomerRec, program: ProgramRec | undefined): boolean {
  if (r.kind === "reminder.birthday") {
    const now = app.clock.now();
    return program?.active === true && program.birthday?.greeting !== false && birthdayOccasion(app, customer, now)?.at === r.occasionAt;
  }
  if (r.kind === "reminder.winBack") {
    return winBackDays(app.store.activePrograms(customer.businessId)) !== undefined && customer.lastSeenAt === r.occasionAt;
  }
  if (!program?.active || !program.reminders?.[ruleOf(r.kind)]) return false;
  const balance = customer.balances[program.id]?.[r.counter] ?? 0;
  const changedAt = customer.balanceChangedAt[program.id]?.[r.counter];
  if (changedAt !== r.occasionAt) return false;
  if (r.kind === "reminder.expiring") {
    const at = expiringOccasions(program, { [r.counter]: balance }, { [r.counter]: changedAt })[0];
    return at !== undefined && app.clock.now() < at.staleFrom;
  }
  return occasionKind(program.rewards, r.counter, balance) === ruleOf(r.kind);
}

function dispatch(app: App, r: ReminderRec): void {
  const customer = app.store.customers.get(r.customerId);
  const program = app.store.programs.get(r.programId);
  if (!featureAllowed(app, r.businessId, app.clock.now(), featureOf(r.kind))) {
    r.state = "skipped";
    log.debug("reminder skipped", { kind: r.kind, reason: "plan" });
    return;
  }
  if (!customer || !isPushReady(app, customer) || !stillValid(app, r, customer, program)) {
    r.state = "skipped";
    log.debug("reminder skipped", { kind: r.kind, reason: customer ? "changed or not push-ready" : "customer gone" });
    return;
  }
  const business = app.store.businesses.get(r.businessId);
  if (r.kind === "reminder.birthday") {
    const locale = businessLocale(app, r.businessId, r.kind);
    const { title, body } = program?.birthday ? greetingTexts(locale, business?.name ?? "", program.birthday) : { title: "", body: "" };
    recordNotification(app, customer.id, { kind: r.kind, title, body, businessId: r.businessId }, { businessId: r.businessId });
    r.state = "dispatched";
    log.debug("birthday greeting sent", { customerId: customer.id });
    return;
  }
  const rule = ruleOf(r.kind);
  if (rule === "expiring") {
    const balance = customer.balances[r.programId]?.[r.counter] ?? 0;
    const expiry = program && expiringOccasions(program, { [r.counter]: balance }, { [r.counter]: r.occasionAt })[0];
    const locale = businessLocale(app, r.businessId, r.kind);
    const { title, body } = expiringTexts(locale, business?.name ?? "", balance, expiry?.staleFrom ?? 0, timeZoneOf(app, customer.id));
    recordNotification(app, customer.id, { kind: r.kind, title, body, businessId: r.businessId }, { businessId: r.businessId });
    r.state = "dispatched";
    return;
  }
  let rewardTitle: string | undefined;
  if (rule !== "winBack" && program) {
    const reward = reminderReward(program.rewards, r.counter, customer.balances[program.id]?.[r.counter] ?? 0, rule);
    const title = reward?.attrs?.public?.["title"];
    if (typeof title === "string") rewardTitle = title;
  }
  const { title, body } = reminderTexts(rule, businessLocale(app, r.businessId, r.kind), business?.name ?? "", rewardTitle);
  // The offer of the rule as it is now; a program turned off since then sends the Reminder without one.
  const offer = rule === "winBack" && program?.active ? program.reminders?.winBack?.offer : undefined;
  const prepared = offer && prepareOffer(app, r.businessId, offer, body, timeZoneOf(app, customer.id));
  recordNotification(app, customer.id, { kind: r.kind, title, body: prepared?.body ?? body, businessId: r.businessId }, { businessId: r.businessId });
  if (offer && prepared) {
    const { counter, amount } = offer;
    createOffer(app, { businessId: r.businessId, customerId: customer.id, reminderId: r.id, programId: r.programId, counter, amount, expiresAt: prepared.expiresAt });
  }
  r.state = "dispatched";
}

/** Delivers every Reminder that is due. */
export function dispatchReminders(app: App): void {
  const now = app.clock.now();
  for (const r of app.store.reminders.values()) {
    if (r.state === "pending" && r.dueAt <= now) dispatch(app, r);
  }
}

/** One pass: find occasions, then deliver; called by the timer and before `/_test/notifications`. */
export function runReminders(app: App): void {
  scanReminders(app);
  dispatchReminders(app);
}

export function startReminders(app: App): () => void {
  log.info("reminders started", { intervalMs: tickMs });
  const timer = setInterval(() => runReminders(app), tickMs);
  // A browser timer is a number without `unref`.
  timer.unref?.();
  return () => clearInterval(timer);
}
