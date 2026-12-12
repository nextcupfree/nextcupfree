// The Cashier of Feedback and the emails about low ratings (docs/protocol.md «Отзывы владельцу»).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app.ts";
import { loadConfig } from "../platform/config.ts";
import type { CustomerRec, GuestRec, OperationRec } from "../store/store.ts";
import type { GuestCaller } from "./access.ts";
import { dispatchLowRatings, patchFeedback, sendFeedback } from "./feedback.ts";
import { exportRows, query } from "./reports.ts";
import { createTestBusiness } from "./test-support.ts";

const hour = 3_600_000;

beforeEach(() => void vi.useFakeTimers({ now: Date.parse("2026-12-12T10:00:00Z") }));
afterEach(() => void vi.useRealTimers());

function setup() {
  const app = new App(loadConfig({}));
  const { businessId } = createTestBusiness(app, { plan: { features: ["export"] } });
  let n = 0;
  const guest = () => {
    const id = `g${++n}`;
    const now = app.clock.now();
    const rec: GuestRec = { id, passkeys: [], createdAt: now };
    app.store.guests.set(id, rec);
    const customer: CustomerRec = { id: `cus_${n}`, businessId, guestId: id, marker: "a", attrs: {}, balances: {}, balanceChangedAt: {}, createdAt: now, lastSeenAt: now };
    app.store.customers.set(customer.id, customer);
    return { customer, caller: { guest: rec } as unknown as GuestCaller };
  };
  const owner = (email: string | undefined, locale: "ru" | "en", lowRatingEmails?: boolean) => {
    const id = `stf_${++n}`;
    app.store.staff.set(id, { id, businessId, role: "owner", displayName: id, ...(email ? { email } : {}), locale, ...(lowRatingEmails !== undefined ? { lowRatingEmails } : {}), attrs: {}, createdAt: app.clock.now(), passkeys: [] });
    return id;
  };
  const rate = (rating: number, input: Partial<Parameters<typeof sendFeedback>[3]> = {}) => {
    const g = guest();
    return sendFeedback(app, g.caller, g.customer.id, { rating, text: "Кофе холодный", ...input }).id;
  };
  const operation = (customerId: string, kind: OperationRec["kind"], staffId: string, at: number) => {
    const id = `op_${++n}`;
    app.store.operations.set(id, { id, businessId, customerId, programId: "prg_1", counter: "stamps", kind, amount: 1, staffId, createdAt: at });
  };
  return { app, businessId, guest, owner, rate, operation };
}

describe("sendFeedback", () => {
  it("keeps the Cashier of the latest accrual within 24 hours", () => {
    const { app, guest, operation } = setup();
    const now = app.clock.now();
    const staffOf = (ops: [OperationRec["kind"], string, number][]) => {
      const g = guest();
      for (const [kind, staffId, at] of ops) operation(g.customer.id, kind, staffId, at);
      return app.store.feedback.get(sendFeedback(app, g.caller, g.customer.id, { rating: 5 }).id)?.staffId;
    };
    expect(staffOf([])).toBeUndefined();
    expect(staffOf([["adjustment", "stf_a", now]])).toBeUndefined();
    expect(staffOf([["accrual", "stf_a", now - 2 * hour], ["accrual", "stf_b", now - hour]])).toBe("stf_b");
    expect(staffOf([["accrual", "stf_a", now - 24 * hour]])).toBeUndefined();
    expect(staffOf([["accrual", "stf_a", now - 24 * hour + 1000]])).toBe("stf_a");
  });
});

describe("patchFeedback", () => {
  it("sets the times once and reopens", () => {
    const { app, rate } = setup();
    const id = rate(2);
    const rec = app.store.feedback.get(id)!;
    const first = app.clock.now();
    patchFeedback(app, id, { resolved: true });
    vi.advanceTimersByTime(1000);
    patchFeedback(app, id, { resolved: true, note: " Позвонили " });
    expect(rec).toMatchObject({ readAt: first, resolvedAt: first, note: "Позвонили" });
    patchFeedback(app, id, { resolved: false, note: null });
    expect(rec).toMatchObject({ readAt: first });
    expect(rec).not.toHaveProperty("resolvedAt");
    expect(rec).not.toHaveProperty("note");
  });

  it("changes nothing when the note is refused", () => {
    const { app, rate } = setup();
    const id = rate(2);
    expect(() => patchFeedback(app, id, { resolved: true, note: " " })).toThrow();
    expect(app.store.feedback.get(id)?.resolvedAt).toBeUndefined();
  });
});

describe("dispatchLowRatings", () => {
  it("writes to every Owner who wants it, in their language and without the text", () => {
    const { app, owner, rate } = setup();
    owner("anna@example.com", "ru");
    owner("ben@example.com", "en");
    owner("off@example.com", "ru", false);
    owner(undefined, "ru");
    rate(4);
    dispatchLowRatings(app);
    expect(app.store.emails).toEqual([]);
    rate(3, { reasons: ["price", "speed"] });
    dispatchLowRatings(app);
    expect(app.store.emails.map((e) => [e.to, e.kind, e.locale, e.token])).toEqual([["ben@example.com", "low-rating", "en", undefined], ["anna@example.com", "low-rating", "ru", undefined]]);
    expect(app.store.emails[1]?.text).toContain("скорость, цена");
    expect(app.store.emails[1]?.text).not.toContain("холодный");
    dispatchLowRatings(app);
    expect(app.store.emails).toHaveLength(2);
  });

  it("collects the low ratings of an hour and leaves out the read ones", () => {
    const { app, owner, rate } = setup();
    owner("anna@example.com", "ru");
    rate(1);
    dispatchLowRatings(app);
    const read = rate(2);
    rate(2);
    rate(3);
    patchFeedback(app, read, { read: true });
    vi.advanceTimersByTime(hour - 1000);
    dispatchLowRatings(app);
    expect(app.store.emails).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    dispatchLowRatings(app);
    expect(app.store.emails).toHaveLength(2);
    expect(app.store.emails[0]?.text).toContain("Новых низких оценок: 2.");
  });
});

describe("report datasets", () => {
  it("has one row per reason and breaks export ties by reason", () => {
    const { app, businessId, rate } = setup();
    const id = rate(2, { reasons: ["speed", "service", "price"] });
    rate(5);
    const business = app.store.businesses.get(businessId)!;
    const caller = { business } as unknown as Parameters<typeof query>[1];
    expect(query(app, caller, { dataset: "feedback", measures: ["count", "avg:rating"] }).rows).toEqual([[2, 3.5]]);
    expect(query(app, caller, { dataset: "feedbackReasons", dimensions: ["reason"], measures: ["count"] }).rows).toEqual([["price", 1], ["service", 1], ["speed", 1]]);
    const out = exportRows(app, caller, { dataset: "feedbackReasons", fields: ["id", "reason"], format: "json" });
    expect("json" in out && out.json.rows).toEqual([[id, "price"], [id, "service"], [id, "speed"]]);
    const csv = exportRows(app, caller, { dataset: "feedback", format: "csv" });
    expect("csv" in csv && csv.csv.split("\r\n")[0]).toBe("\uFEFFid,customerId,locationId,staffId,rating,text,readAt,resolvedAt,createdAt");
  });
});
