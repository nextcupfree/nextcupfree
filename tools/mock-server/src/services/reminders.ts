// Reminders (docs/protocol.md, «Напоминания»): a scan finds due, fresh occasions of Push-ready
// Customers and queues one Reminder per occasion within the 24-hour spacing and the weekly
// limit; the dispatch checks the Reminder again at its delivery time (quiet hours).
import type { App } from "../app.ts";
import { deliveryTime, weekMs } from "../models/broadcast.ts";
import { effectivePlan, hasFeature, quotaOf, remindersFeature } from "../models/plan.ts";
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
import { quotaWeek, timeZoneOf } from "./broadcasts.ts";
import { remindersSince, weeklyNotifications } from "./notification-quota.ts";
import { isPushReady } from "./views.ts";

const log = logger("reminders");
const tickMs = 1000;

/** An occasion: its time `at` (part of its identity), due from `dueFrom`, stale from `staleFrom`. */
type Occasion = { programId: string; counter: string; kind: ReminderKind; at: number; dueFrom: number; staleFrom: number };

const dayMs = 86400_000;

/** Due and stale times of an `afterDays` rule. */
function window(at: number, afterDays: number): Pick<Occasion, "dueFrom" | "staleFrom"> {
  const dueFrom = at + afterDays * dayMs;
  return { dueFrom, staleFrom: dueFrom + freshDays * dayMs };
}

const ruleOf = (kind: ReminderKind) => kind.slice("reminder.".length) as ReminderRule;

/** One Reminder per occasion; `winBack` is one per Customer, not per program. */
function keyOf(customerId: string, o: Pick<Occasion, "programId" | "counter" | "kind" | "at">): string {
  const programId = o.kind === "reminder.winBack" ? "" : o.programId;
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
  const business = app.store.businesses.get(businessId);
  return business !== undefined && hasFeature(effectivePlan(business, now), remindersFeature);
}

/** Queues a Reminder for every due, fresh occasion that has none yet and is not held. */
export function scanReminders(app: App): void {
  const now = app.clock.now();
  const allowed = new Map<string, boolean>();
  for (const customer of app.store.customers.values()) {
    if (!isPushReady(app, customer)) continue;
    let ok = allowed.get(customer.businessId);
    if (ok === undefined) {
      ok = remindersAllowed(app, customer.businessId, now);
      allowed.set(customer.businessId, ok);
    }
    if (!ok) continue;
    for (const o of occasionsOf(app, customer)) {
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
  if (!remindersAllowed(app, r.businessId, app.clock.now())) {
    r.state = "skipped";
    log.debug("reminder skipped", { kind: r.kind, reason: "plan" });
    return;
  }
  if (!customer || !isPushReady(app, customer) || !stillValid(app, r, customer, program)) {
    r.state = "skipped";
    log.debug("reminder skipped", { kind: r.kind, reason: customer ? "changed or not push-ready" : "customer gone" });
    return;
  }
  const rule = ruleOf(r.kind);
  const business = app.store.businesses.get(r.businessId);
  if (rule === "expiring") {
    const balance = customer.balances[r.programId]?.[r.counter] ?? 0;
    const expiry = program && expiringOccasions(program, { [r.counter]: balance }, { [r.counter]: r.occasionAt })[0];
    const { title, body } = expiringTexts("ru", business?.name ?? "", balance, expiry?.staleFrom ?? 0, timeZoneOf(app, customer.id));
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
  // The mock keeps no Owner language: texts are Russian, the default of the protocol.
  const { title, body } = reminderTexts(rule, "ru", business?.name ?? "", rewardTitle);
  recordNotification(app, customer.id, { kind: r.kind, title, body, businessId: r.businessId }, { businessId: r.businessId });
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
  timer.unref();
  return () => clearInterval(timer);
}
