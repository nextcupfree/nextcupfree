import { describe, expect, it } from "vitest";
import { effectivePlan, extendPaidPeriod, freePlan, paidPeriodOf, paidPlan, parsePlanOffers, startTrialPlan, tooFarAhead, trialDays, trialOf, type PlanHolder } from "./plan.ts";

const now = Date.parse("2026-12-09T12:00:00Z");
const day = 86_400_000;
const endsAt = now + trialDays * day;
const paid = { ...paidPlan(), id: "paid" };

const free: PlanHolder = { plan: freePlan() };
const active: PlanHolder = { plan: freePlan(), ...startTrialPlan(now) };
const paidBase: PlanHolder = { plan: paid };

describe("paidPlan", () => {
  it("has every paid feature and no Location, Register or Program quota", () => {
    const p = paidPlan();
    expect([...p.features].sort()).toEqual(["birthday", "branding", "broadcasts", "broadcasts.scheduled", "broadcasts.segments", "export", "happyHours", "referrals", "reminders", "reports.builder", "surveys", "tiers"]);
    expect(p.quotas).toEqual({ "broadcasts.perCustomerPerWeek": 2, "attrs.maxBytes": 4096, "images.max": 20, "cardImports.max": 10_000, "bagCodes.max": 5000, "partners.max": 10 });
  });
});

describe("freePlan", () => {
  it("allows 2 Partnerships", () => {
    expect(freePlan().quotas["partners.max"]).toBe(2);
  });
});

describe("startTrialPlan", () => {
  it("copies the paid template as `trial` and ends 14 days later", () => {
    const t = startTrialPlan(now);
    expect(t.trialPlan).toEqual({ ...paidPlan(), id: "trial" });
    expect(t.trialEndsAt).toBe(endsAt);
  });
});

describe("effectivePlan and trialOf", () => {
  const rows: Array<[string, PlanHolder, number, string, ReturnType<typeof trialOf>]> = [
    ["free, never started", free, now, "free", { status: "available" }],
    ["free, trial lasts", active, now + day, "trial", { status: "active", endsAt }],
    ["free, one second before the end", active, endsAt - 1000, "trial", { status: "active", endsAt }],
    ["free, exactly at the end", active, endsAt, "free", { status: "ended", endsAt }],
    ["free, after the end", active, endsAt + day, "free", { status: "ended", endsAt }],
    ["paid, never started", paidBase, now, "paid", { status: "unavailable" }],
    ["paid wins over a lasting trial", { ...active, plan: paid }, now + day, "paid", { status: "unavailable" }],
  ];

  it.each(rows)("%s", (_name, holder, at, planId, trial) => {
    expect(effectivePlan(holder, at).id).toBe(planId);
    expect(trialOf(holder, at)).toEqual(trial);
  });

  it("returns the stored plan itself when no trial applies", () => {
    expect(effectivePlan(free, now)).toBe(free.plan);
  });
});

describe("the Paid period", () => {
  const paidUntil = now + 30 * day;
  const prepaid: PlanHolder = { plan: freePlan(), paidPlan: paidPlan(), paidUntil };

  it("gives the paid plan until paidUntil, then the free plan", () => {
    expect(effectivePlan(prepaid, paidUntil - 1000).id).toBe("paid");
    expect(effectivePlan(prepaid, paidUntil).id).toBe("free");
    expect(paidPeriodOf(prepaid, paidUntil - 1000)).toEqual({ status: "active", endsAt: paidUntil });
    expect(paidPeriodOf(prepaid, paidUntil)).toEqual({ status: "ended", endsAt: paidUntil });
    expect(paidPeriodOf(free, now)).toEqual({ status: "none" });
  });

  it("wins over a lasting Trial and loses to an operator plan", () => {
    expect(effectivePlan({ ...active, paidPlan: paidPlan(), paidUntil }, now + day).id).toBe("paid");
    expect(effectivePlan({ ...prepaid, plan: { ...paid, id: "gold" } }, now).id).toBe("gold");
  });

  it("makes the Trial unavailable once a payment succeeded", () => {
    expect(trialOf(prepaid, now)).toEqual({ status: "unavailable" });
    expect(trialOf(prepaid, paidUntil + day)).toEqual({ status: "unavailable" });
  });

  it("is extended from its end, or from now when it has ended", () => {
    expect(extendPaidPeriod(free, now, 30)).toEqual({ paidFrom: now, paidUntil: now + 30 * day });
    expect(extendPaidPeriod(prepaid, now, 30)).toEqual({ paidFrom: paidUntil, paidUntil: paidUntil + 30 * day });
    expect(extendPaidPeriod(prepaid, paidUntil + day, 30)).toEqual({ paidFrom: paidUntil + day, paidUntil: paidUntil + 31 * day });
  });

  it("refuses to prepay more than 365 days ahead", () => {
    expect(tooFarAhead(free, now)).toBe(false);
    expect(tooFarAhead({ ...prepaid, paidUntil: now + 365 * day }, now)).toBe(false);
    expect(tooFarAhead({ ...prepaid, paidUntil: now + 365 * day + 1 }, now)).toBe(true);
  });
});

describe("parsePlanOffers", () => {
  it("reads id:days:amount lists and turns off on an empty value", () => {
    expect(parsePlanOffers("month:30:99000, year:365:990000")).toEqual([
      { id: "month", days: 30, price: { amount: 99000, currency: "RUB" } },
      { id: "year", days: 365, price: { amount: 990000, currency: "RUB" } },
    ]);
    expect(parsePlanOffers("")).toEqual([]);
    expect(() => parsePlanOffers("month:0:100")).toThrow(/MOCK_PLAN_OFFERS/);
    expect(() => parsePlanOffers("month:30:1,month:60:2")).toThrow(/MOCK_PLAN_OFFERS/);
  });
});
