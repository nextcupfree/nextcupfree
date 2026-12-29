// The Weekly email to the Owners (docs/protocol.md «Письмо недели»): numbers of the last week, at most
// one Advice and an unsubscribe link that works without signing in.
import type { App } from "../app.ts";
import { emailLink } from "../models/email.ts";
import { effectivePlan, hasFeature } from "../models/plan.ts";
import { freshDays } from "../models/reminder.ts";
import { weeklyTexts } from "../models/weekly-email.ts";
import { isTimeZone, localMidnight, localParts, startOf } from "../models/zoned-time.ts";
import { notFound } from "../platform/errors.ts";
import { newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { BusinessRec, S } from "../store/store.ts";
import { isPushReady } from "./views.ts";

const log = logger("weekly-email");
const tickMs = 1000;
const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const defaultTimeZone = "Europe/Moscow";

/** Sent on Monday from 9:00 local, at most this much later. */
const sendHour = 9;
const sendWindowMs = 48 * hourMs;

/** "Came back" counts as the admin report on guests who came back. */
const visitMs = 7 * dayMs;
const awayMs = 14 * dayMs;

/** The `winBack` Advice: no Scan for so long. */
const awayDays = 30;

type Weekly = S["TestWeeklyEmail"];
export type WeeklyAdvice = S["TestWeeklyAdvice"];

/** A finished week, Monday to Monday; `daysBeforeEnd` is a local midnight. */
type Week = { start: number; end: number; date: string; timeZone: string; daysBeforeEnd: (days: number) => number };

function lastWeek(now: number, timeZone: string): Week {
  const end = startOf(now, "week", timeZone);
  const p = localParts(end, timeZone);
  const daysBeforeEnd = (days: number) => localMidnight(p.year, p.month, p.day - days, timeZone);
  const start = daysBeforeEnd(7);
  return { start, end, date: dateOf(start, timeZone), timeZone, daysBeforeEnd };
}

function dateOf(ms: number, timeZone: string): string {
  const p = localParts(ms, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** The time zone of the earliest active Location that has one. */
function timeZoneOf(app: App, businessId: string): string {
  const [first] = app.store
    .activeLocations(businessId)
    .filter((l) => l.timezone !== undefined && isTimeZone(l.timezone))
    .sort((a, b) => a.createdAt - b.createdAt);
  return first?.timezone ?? defaultTimeZone;
}

/** The guests whose return visit was in the week; undefined when no message could have brought anyone back. */
function cameBack(app: App, businessId: string, week: Week): { guests: number; receipts: number } | undefined {
  const messages = app.store.notifications.filter(
    (n) =>
      n.businessId === businessId && n.customerId !== undefined && n.sentAt >= week.start - visitMs && n.sentAt < week.end &&
      (n.payload.kind === "broadcast" || n.payload.kind.startsWith("reminder.")),
  );
  if (messages.length === 0) return undefined;
  const visits = new Map<string, number[]>();
  for (const s of app.store.scans.values()) if (s.businessId === businessId) visits.set(s.customerId, [...(visits.get(s.customerId) ?? []), s.scannedAt]);
  for (const own of visits.values()) own.sort((a, b) => a - b);
  /** Customer and local day of each return visit. */
  const days = new Set<string>();
  const guests = new Set<string>();
  const dayKey = (customerId: string, ms: number) => `${customerId}:${dateOf(ms, week.timeZone)}`;
  for (const m of messages) {
    const customerId = m.customerId ?? "";
    const own = visits.get(customerId) ?? [];
    const next = Math.min(Infinity, ...messages.filter((x) => x.customerId === customerId && x.sentAt > m.sentAt).map((x) => x.sentAt));
    const visit = own.find((at) => at >= m.sentAt && at <= m.sentAt + visitMs && at < next);
    if (visit === undefined || visit < week.start || visit >= week.end) continue;
    if (m.payload.kind !== "reminder.winBack" && own.some((at) => at < m.sentAt && at > m.sentAt - awayMs)) continue;
    guests.add(customerId);
    days.add(dayKey(customerId, visit));
  }
  let receipts = 0;
  for (const o of app.store.operations.values()) {
    if (o.businessId !== businessId || o.kind !== "accrual" || o.receiptAmount === undefined || o.createdAt < week.start || o.createdAt >= week.end) continue;
    if (days.has(dayKey(o.customerId, o.createdAt))) receipts += o.receiptAmount;
  }
  return { guests: guests.size, receipts };
}

function visitsBetween(app: App, businessId: string, from: number, to: number): number[] {
  return [...app.store.scans.values()].filter((s) => s.businessId === businessId && s.scannedAt >= from && s.scannedAt < to).map((s) => s.scannedAt);
}

function countWeek(app: App, business: BusinessRec, week: Week, visits: number): Weekly {
  const before = week.daysBeforeEnd(14);
  const inWeek = (at: number | undefined) => at !== undefined && at >= week.start && at < week.end;
  const back = cameBack(app, business.id, week);
  return {
    weekStart: week.date,
    visits,
    ...(business.createdAt <= before ? { previousVisits: visitsBetween(app, business.id, before, week.start).length } : {}),
    newCustomers: [...app.store.customers.values()].filter((c) => c.businessId === business.id && inWeek(c.createdAt)).length,
    ...(back
      ? { cameBack: back.guests, ...(back.receipts > 0 ? { receipts: back.receipts } : {}) }
      : { rewards: [...app.store.redemptions.values()].filter((r) => r.businessId === business.id && r.status === "confirmed" && inWeek(r.confirmedAt)).length }),
  };
}

/** ISO weekday with clearly fewer Scans than the other open weekdays, over 8 weeks. */
export function quietDay(visits: readonly number[], timeZone: string): number | undefined {
  if (visits.length < 100) return undefined;
  const dates = new Map<string, { weekday: number; visits: number }>();
  for (const at of visits) {
    const date = dateOf(at, timeZone);
    const day = dates.get(date) ?? { weekday: localParts(at, timeZone).weekday, visits: 0 };
    day.visits++;
    dates.set(date, day);
  }
  const open = [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) => {
    const own = [...dates.values()].filter((d) => d.weekday === weekday);
    return own.length < 4 ? [] : [{ weekday, average: own.reduce((sum, d) => sum + d.visits, 0) / own.length }];
  });
  if (open.length < 3) return undefined;
  const quiet = open.reduce((least, d) => (d.average < least.average ? d : least));
  const others = open.filter((d) => d !== quiet);
  return quiet.average < 0.6 * (others.reduce((sum, d) => sum + d.average, 0) / others.length) ? quiet.weekday : undefined;
}

/** The first rule that fits, without the Advice of the three weeks before. */
function advise(app: App, business: BusinessRec, week: Week): WeeklyAdvice | undefined {
  const plan = effectivePlan(business, app.clock.now());
  const programs = app.store.activePrograms(business.id);
  const customers = [...app.store.customers.values()].filter((c) => c.businessId === business.id);
  const recent = new Set([1, 2, 3].map((weeks) => app.store.weeklyEmails.get(weekKey(business.id, dateOf(week.daysBeforeEnd(7 + weeks * 7), week.timeZone)))?.advice));

  if (!recent.has("winBack") && hasFeature(plan, "reminders") && programs.length > 0 && programs.every((p) => !p.reminders?.winBack)) {
    // A Reminder with `afterDays: 30` is stale `freshDays` later: guests away for longer would never get it.
    const guests = customers.filter((c) => c.lastSeenAt <= week.daysBeforeEnd(awayDays) && c.lastSeenAt > week.daysBeforeEnd(awayDays + freshDays) && isPushReady(app, c)).length;
    log.debug("winBack advice checked", { businessId: business.id, guests });
    if (guests >= 10) return { kind: "winBack", guests };
  }
  if (!recent.has("happyHours") && hasFeature(plan, "happyHours") && programs.length > 0) {
    const weekday = quietDay(visitsBetween(app, business.id, week.daysBeforeEnd(56), week.end), week.timeZone);
    if (weekday !== undefined && !programs.some((p) => p.happyHours?.windows.some((w) => w.days.includes(weekday)))) return { kind: "happyHours", weekday };
  }
  if (!recent.has("askForPush")) {
    const fresh = customers.filter((c) => c.createdAt >= week.daysBeforeEnd(28) && c.createdAt < week.end);
    if (fresh.length >= 20 && fresh.filter((c) => isPushReady(app, c)).length * 100 < fresh.length * 30) return { kind: "askForPush" };
  }
  return undefined;
}

const weekKey = (businessId: string, date: string) => `${businessId}:${date}`;

/** Sends every Weekly email that is due; a week is handled once, with or without an email. */
export function dispatchWeeklyEmails(app: App): void {
  const now = app.clock.now();
  for (const business of app.store.businesses.values()) {
    const timeZone = timeZoneOf(app, business.id);
    const week = lastWeek(now, timeZone);
    const key = weekKey(business.id, week.date);
    const from = week.end + sendHour * hourMs;
    if (now < from || now >= from + sendWindowMs || app.store.weeklyEmails.has(key)) continue;
    const owners = [...app.store.staff.values()].filter((s) => s.businessId === business.id && s.role === "owner" && s.email !== undefined && s.weeklyEmails !== false);
    const visits = visitsBetween(app, business.id, week.start, week.end).length;
    if (owners.length === 0 || visits === 0) {
      app.store.weeklyEmails.set(key, {});
      log.debug("weekly email skipped", { businessId: business.id, week: week.date, reason: visits === 0 ? "no visits" : "no recipients" });
      continue;
    }
    const advice = advise(app, business, week);
    const weekly: Weekly = { ...countWeek(app, business, week, visits), ...(advice ? { advice } : {}) };
    app.store.weeklyEmails.set(key, advice ? { advice: advice.kind } : {});
    for (const o of owners) {
      const token = (o.weeklyEmailToken ??= newToken(32));
      const links = {
        stats: new URL("/reports", `${app.config.adminAppUrl}/`).toString(),
        programs: new URL("/programs", `${app.config.adminAppUrl}/`).toString(),
        unsubscribe: emailLink({ kind: "weekly", token }, app.config),
      };
      app.store.emails.unshift({ to: o.email ?? "", kind: "weekly", token, sentAt: now, locale: o.locale, weekly, ...weeklyTexts(o.locale, business.name, weekly, links) });
    }
    log.debug("weekly email", { businessId: business.id, week: week.date, recipients: owners.length, advice: advice?.kind ?? null });
  }
}

export function startWeeklyEmails(app: App): () => void {
  log.info("weekly emails started", { intervalMs: tickMs });
  const timer = setInterval(() => dispatchWeeklyEmails(app), tickMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

/** `unsubscribeWeeklyEmail`: the token is the permission; a repeat changes nothing. */
export function unsubscribeWeeklyEmail(app: App, token: string): void {
  const owner = [...app.store.staff.values()].find((s) => s.weeklyEmailToken !== undefined && s.weeklyEmailToken === token);
  if (!owner) throw notFound("token");
  owner.weeklyEmails = false;
  log.debug("weekly email unsubscribed", { staffId: owner.id });
}
