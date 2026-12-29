// The Weekly email (docs/protocol.md «Письмо недели»): numbers, Advice, sending and unsubscribing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app.ts";
import { locales } from "../models/locale.ts";
import { weeklyTexts } from "../models/weekly-email.ts";
import { loadConfig } from "../platform/config.ts";
import type { CustomerRec, S } from "../store/store.ts";
import { scanReminders } from "./reminders.ts";
import { createTestBusiness } from "./test-support.ts";
import { dispatchWeeklyEmails, quietDay, unsubscribeWeeklyEmail } from "./weekly-email.ts";

const hour = 3_600_000;
const day = 24 * hour;
/** The week of the tests, Moscow time. */
const start = Date.parse("2026-12-21T00:00:00+03:00");
const end = start + 7 * day;
const due = end + 9 * hour;
const noon = start + 12 * hour;

beforeEach(() => void vi.useFakeTimers({ now: due }));
afterEach(() => void vi.useRealTimers());

function setup(features: string[] = []) {
  const app = new App(loadConfig({}));
  const { businessId } = createTestBusiness(app, { plan: { features } });
  const business = app.store.businesses.get(businessId)!;
  business.createdAt = start - 60 * day;
  const program = app.store.activePrograms(businessId)[0]!;
  const registerId = app.store.activeRegisters(businessId)[0]!.id;
  let n = 0;
  const owner = (email: string, locale: S["Locale"] = "ru", weeklyEmails?: boolean) => {
    const id = `stf_${++n}`;
    app.store.staff.set(id, { id, businessId, role: "owner", displayName: id, email, locale, ...(weeklyEmails !== undefined ? { weeklyEmails } : {}), attrs: {}, createdAt: start, passkeys: [] });
  };
  owner("anna@example.com");
  const guest = (createdAt = start - 50 * day, ready = false) => {
    const id = `g${++n}`;
    app.store.guests.set(id, { id, passkeys: [], createdAt });
    if (ready) app.store.devices.set(id, { id, token: id, guestId: id, push: { endpoint: `https://push.example/${id}`, keys: { p256dh: "k", auth: "a" } }, createdAt });
    const customer: CustomerRec = { id: `cus_${n}`, businessId, guestId: id, marker: "a", attrs: {}, balances: {}, balanceChangedAt: {}, createdAt, lastSeenAt: createdAt, ...(ready ? { consent: { textVersion: "v1", at: createdAt } } : {}) };
    app.store.customers.set(customer.id, customer);
    return customer;
  };
  const scan = (customerId: string, ...times: number[]) => {
    for (const at of times) {
      const id = `scn_${++n}`;
      app.store.scans.set(id, { id, businessId, registerId, customerId, deviceId: "d", marker: "a", scannedAt: at, createdAt: at });
    }
  };
  const message = (customerId: string, kind: string, sentAt: number) => {
    app.store.notifications.unshift({ id: `ntf_${++n}`, businessId, customerId, payload: { kind, title: "t", body: "b" } as S["NotificationPayload"], sentAt });
  };
  const receipt = (customerId: string, createdAt: number, receiptAmount: number) => {
    const id = `op_${++n}`;
    app.store.operations.set(id, { id, businessId, customerId, programId: program.id, counter: "stamps", kind: "accrual", amount: 1, receiptAmount, createdAt });
  };
  const send = () => {
    app.store.emails = [];
    dispatchWeeklyEmails(app);
    return app.store.emails;
  };
  return { app, businessId, business, program, owner, guest, scan, message, receipt, send, weekly: () => send()[0]?.weekly };
}

describe("numbers", () => {
  it("counts the week from Monday to Monday", () => {
    const { guest, scan, weekly } = setup();
    scan(guest().id, start - 7 * day - 1, start - 7 * day, start - 1, start, end - 1, end);
    for (const at of [start - 1, start, end]) guest(at);
    expect(weekly()).toEqual({ weekStart: "2026-12-21", visits: 2, previousVisits: 2, newCustomers: 1, rewards: 0 });
  });

  it("does not compare with a week the business did not have", () => {
    const { business, guest, scan, weekly } = setup();
    business.createdAt = start - 7 * day + 1;
    scan(guest().id, noon);
    expect(weekly()).not.toHaveProperty("previousVisits");
  });

  // The cases of came-back.test.ts of the admin app, seen from the week of the visit.
  const sent = start - 2 * day;
  it.each<[string, [string, number][], number[], number]>([
    ["exactly 7 days after", [["broadcast", sent]], [sent + 7 * day], 1],
    ["later than 7 days", [["broadcast", sent]], [sent + 7 * day + 1], 0],
    ["away for exactly 14 days", [["broadcast", sent]], [sent - 14 * day, noon], 1],
    ["seen within 14 days", [["broadcast", sent]], [sent - 14 * day + 1, noon], 0],
    ["a visit before the week", [["broadcast", sent]], [sent + day, noon], 0],
    ["a visit before the message", [["broadcast", noon + day]], [noon], 0],
    ["a visit after two messages", [["broadcast", sent], ["reminder.rewardWaiting", noon - hour]], [noon], 1],
    ["a second message after a recent visit", [["broadcast", sent], ["reminder.rewardWaiting", start + 2 * day]], [sent + day, start + 3 * day], 0],
    ["win-back always counts as away", [["reminder.winBack", sent]], [sent - 7 * day, noon], 1],
    ["other notifications", [["redemption.confirm", sent], ["broadcast", end - hour]], [noon], 0],
  ])("came back: %s", (_name, messages, scans, cameBack) => {
    const { guest, scan, message, weekly } = setup();
    const { id } = guest();
    for (const [kind, at] of messages) message(id, kind, at);
    scan(id, ...scans);
    scan(guest().id, noon);
    expect(weekly()).toMatchObject({ cameBack });
  });

  it("still counts a guest who came back and then deleted their data", () => {
    const { app, guest, scan, message, receipt, weekly } = setup();
    const { id } = guest();
    message(id, "broadcast", start - day);
    scan(id, noon);
    receipt(id, noon, 60_000);
    app.store.customers.delete(id);
    expect(weekly()).toMatchObject({ visits: 1, newCustomers: 0, cameBack: 1, receipts: 60_000 });
  });

  it("adds the receipts of the local day of the visit", () => {
    const { guest, scan, message, receipt, weekly } = setup();
    const { id } = guest();
    const visit = Date.parse("2026-12-22T23:30:00+03:00");
    message(id, "broadcast", start - day);
    scan(id, visit);
    receipt(id, visit + 10 * 60_000, 60_000);
    receipt(id, visit + 40 * 60_000, 7_000);
    expect(weekly()).toMatchObject({ cameBack: 1, receipts: 60_000 });
  });
});

describe("sending", () => {
  it("keeps to Monday 9:00 and the 48 hours after it", () => {
    for (const [at, count] of [[due - 1, 0], [due, 1], [due + 48 * hour - 1, 1], [due + 48 * hour, 0]] as const) {
      vi.setSystemTime(at);
      const { guest, scan, send } = setup();
      scan(guest().id, noon);
      expect(send()).toHaveLength(count);
    }
  });

  it("goes once to every Owner who wants it, never for an empty week", () => {
    const { owner, guest, scan, send } = setup();
    owner("ben@example.com", "en");
    owner("off@example.com", "ru", false);
    const { id } = guest();
    scan(id, noon);
    expect(send().map((e) => [e.to, e.kind, e.locale])).toEqual([["ben@example.com", "weekly", "en"], ["anna@example.com", "weekly", "ru"]]);
    expect(send()).toEqual([]);
    vi.setSystemTime(due + 7 * day);
    expect(send()).toEqual([]);
    scan(id, noon + 7 * day);
    expect(send()).toEqual([]);
  });

  it("uses the time zone of the first Location", () => {
    const { app, businessId, guest, scan, send } = setup();
    app.store.activeLocations(businessId)[0]!.timezone = "Asia/Vladivostok";
    const localStart = Date.parse("2026-12-21T00:00:00+10:00");
    scan(guest().id, localStart, localStart - 1);
    vi.setSystemTime(localStart + 7 * day + 9 * hour);
    expect(send()[0]?.weekly).toMatchObject({ visits: 1, previousVisits: 1, weekStart: "2026-12-21" });
  });

  it("stops after unsubscribing, also twice", () => {
    const { app, guest, scan, send } = setup();
    const { id } = guest();
    scan(id, noon, noon + 7 * day);
    const token = send()[0]?.token ?? "";
    expect(() => unsubscribeWeeklyEmail(app, `${token}x`)).toThrow();
    unsubscribeWeeklyEmail(app, token);
    unsubscribeWeeklyEmail(app, token);
    vi.setSystemTime(due + 7 * day);
    expect(send()).toEqual([]);
  });
});

describe("advice", () => {
  const awayGuests = (s: ReturnType<typeof setup>, count: number) => {
    for (let i = 0; i < count; i++) s.guest(end - 30 * day, true);
    s.scan(s.guest().id, noon);
  };
  /** 8 weeks of 4 visits a day, but one on Tuesdays. */
  const quietTuesdays = (s: ReturnType<typeof setup>) => {
    const { id } = s.guest();
    for (let d = 0; d < 56; d++) for (let i = 0; i < (d % 7 === 1 ? 1 : 4); i++) s.scan(id, end - (56 - d) * day + (10 + i) * hour);
  };

  it("offers the win-back reminder from 10 reachable guests", () => {
    const ten = setup(["reminders"]);
    awayGuests(ten, 10);
    expect(ten.weekly()?.advice).toEqual({ kind: "winBack", guests: 10 });
    const nine = setup(["reminders"]);
    awayGuests(nine, 9);
    expect(nine.weekly()).not.toHaveProperty("advice");
    const free = setup();
    awayGuests(free, 10);
    expect(free.weekly()).not.toHaveProperty("advice");
    const on = setup(["reminders"]);
    on.program.reminders = { winBack: { afterDays: 30 } };
    awayGuests(on, 10);
    expect(on.weekly()).not.toHaveProperty("advice");
  });

  it("counts only guests the win-back reminder still reaches", () => {
    const s = setup(["reminders"]);
    awayGuests(s, 9);
    s.guest(end - 60 * day + 1, true);
    for (const days of [60, 90, 365]) s.guest(end - days * day, true);
    expect(s.weekly()?.advice).toEqual({ kind: "winBack", guests: 10 });
    const late = setup(["reminders"]);
    for (let i = 0; i < 12; i++) late.guest(end - 90 * day, true);
    late.scan(late.guest().id, noon);
    expect(late.weekly()).not.toHaveProperty("advice");
  });

  it("promises a reminder that the server then sends", () => {
    const s = setup(["reminders"]);
    awayGuests(s, 12);
    for (let i = 0; i < 5; i++) s.guest(end - 90 * day, true);
    const guests = s.weekly()?.advice?.guests;
    s.program.reminders = { winBack: { afterDays: 30 } };
    scanReminders(s.app);
    expect([...s.app.store.reminders.values()].filter((x) => x.kind === "reminder.winBack")).toHaveLength(guests ?? -1);
  });

  it("offers happy hours on the quiet weekday, not again within four weeks", () => {
    const s = setup(["happyHours"]);
    quietTuesdays(s);
    expect(s.weekly()?.advice).toEqual({ kind: "happyHours", weekday: 2 });
    s.app.store.weeklyEmails.delete(`${s.businessId}:2026-12-21`);
    s.app.store.weeklyEmails.set(`${s.businessId}:2026-11-30`, { advice: "happyHours" });
    expect(s.weekly()).not.toHaveProperty("advice");
    s.app.store.weeklyEmails.clear();
    s.app.store.weeklyEmails.set(`${s.businessId}:2026-11-23`, { advice: "happyHours" });
    expect(s.weekly()?.advice?.kind).toBe("happyHours");
  });

  it("asks for notifications when fewer than 30% of 20 new guests have them", () => {
    for (const [ready, kind] of [[5, "askForPush"], [6, undefined]] as const) {
      const s = setup();
      for (let i = 0; i < 20; i++) s.guest(end - 28 * day, i < ready);
      s.scan(s.guest().id, noon);
      expect(s.weekly()?.advice?.kind).toBe(kind);
    }
  });

  it("finds a quiet day only among open days and below 60%", () => {
    const visits = (weeks: number, perDay: number[]) =>
      Array.from({ length: weeks * 7 }, (_, d) => Array.from({ length: perDay[d % 7] ?? 0 }, () => noon - weeks * 7 * day + d * day)).flat();
    expect(quietDay(visits(8, [10, 5, 10, 10, 10, 10, 10]), "Europe/Moscow")).toBe(2);
    expect(quietDay(visits(8, [10, 6, 10, 10, 10, 10, 10]), "Europe/Moscow")).toBeUndefined();
    expect(quietDay(visits(9, [5, 5, 1]), "Europe/Moscow")).toBeUndefined();
    expect(quietDay(visits(8, [10, 1]), "Europe/Moscow")).toBeUndefined();
    expect(quietDay(visits(8, [10, 10, 10, 10, 10, 5, 0]), "Europe/Moscow")).toBe(6);
  });
});

describe("texts", () => {
  const links = { stats: "https://a.example/reports", programs: "https://a.example/programs", unsubscribe: "https://a.example/unsubscribe?token=t" };
  it.each(locales)("fills every place in %s", (locale) => {
    for (const advice of [{ kind: "winBack", guests: 37 }, { kind: "happyHours", weekday: 2 }, { kind: "askForPush" }] as const) {
      const { subject, text } = weeklyTexts(locale, "Кофейня {n}", { weekStart: "2026-12-21", visits: 1201, previousVisits: 983, newCustomers: 14, cameBack: 5, receipts: 345_050, advice }, links);
      expect(subject).toMatch(/21.*27/);
      for (const part of ["Кофейня {n}", "1201", "983", "14", "3450", links.stats, links.unsubscribe]) expect(text).toContain(part);
      expect(text.replace("Кофейня {n}", "")).not.toMatch(/[{}]|undefined/);
      if (advice.kind === "winBack") expect(text).toMatch(/30.*60.*37/);
    }
  });

  it("names the weekday and leaves out what is absent", () => {
    const { text } = weeklyTexts("ru", "Кофейня", { weekStart: "2026-12-21", visits: 3, newCustomers: 1, rewards: 2, advice: { kind: "happyHours", weekday: 2 } }, links);
    expect(text).toContain("Визиты: 3\nНовые гости: 1\nВыдано наград: 2\n");
    expect(text).toContain("вторник");
    expect(text).toContain(links.programs);
  });
});
