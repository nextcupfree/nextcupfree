import { describe, expect, it } from "vitest";
import { effectivePlan, freePlan, paidPlan, startTrialPlan, trialDays, trialOf, type PlanHolder } from "./plan.ts";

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
    expect([...p.features].sort()).toEqual(["branding", "broadcasts", "broadcasts.scheduled", "broadcasts.segments", "export", "reminders", "reports.builder"]);
    expect(p.quotas).toEqual({ "broadcasts.perCustomerPerWeek": 2, "attrs.maxBytes": 4096, "images.max": 20, "cardImports.max": 10_000 });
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
