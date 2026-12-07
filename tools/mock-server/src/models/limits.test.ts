import { describe, expect, it } from "vitest";
import { Failure } from "../platform/errors.ts";
import { checkAccrualLimits, type LimitInput } from "./limits.ts";

const now = Date.parse("2026-12-07T12:00:00Z");
const min = 60_000;
const rewards = [{ id: "free-coffee", counter: "stamps", cost: 6 }];

function fail(input: Partial<LimitInput>): Failure {
  try {
    checkAccrualLimits({ config: {}, rewards, counter: "stamps", balance: 0, amount: 1, history: [], now, ...input });
  } catch (err) {
    if (err instanceof Failure) return err;
    throw err;
  }
  throw new Error("expected LIMIT_EXCEEDED");
}

describe("checkAccrualLimits", () => {
  it("passes within all limits", () => {
    expect(() =>
      checkAccrualLimits({ config: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0 }, rewards, counter: "stamps", balance: 2, amount: 3, history: [], now }),
    ).not.toThrow();
  });

  it("reports maxPerOperation with allowed", () => {
    expect(fail({ config: { maxPerOperation: 3 }, amount: 4 })).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "maxPerOperation", allowed: 3 } });
  });

  it("caps the balance at the largest reward without carry-over and never truncates", () => {
    expect(fail({ balance: 5, amount: 2 }).details).toEqual({ limit: "carryOver", allowed: 1 });
    expect(fail({ balance: 7, amount: 1 }).details).toEqual({ limit: "carryOver", allowed: 0 });
    expect(() => checkAccrualLimits({ config: { carryOver: true }, rewards, counter: "stamps", balance: 7, amount: 3, history: [], now })).not.toThrow();
    expect(() => checkAccrualLimits({ config: {}, rewards: [], counter: "stamps", balance: 70, amount: 3, history: [], now })).not.toThrow();
  });

  it("reports cooldownMinutes with retryAfterSeconds", () => {
    const err = fail({ config: { cooldownMinutes: 10 }, history: [{ amount: 1, createdAt: now - 4 * min }] });
    expect(err.details).toEqual({ limit: "cooldownMinutes", allowed: 0, retryAfterSeconds: 360 });
  });

  it("counts maxPerDay over a rolling 24 hours and says when waiting helps", () => {
    const history = [
      { amount: 3, createdAt: now - 2 * 3600_000 },
      { amount: 2, createdAt: now - 3600_000 },
    ];
    const err = fail({ config: { maxPerDay: 5 }, history, amount: 1 });
    expect(err.details).toEqual({ limit: "maxPerDay", allowed: 0, retryAfterSeconds: 22 * 3600 });
    const old = [{ amount: 5, createdAt: now - 25 * 3600_000 }];
    expect(() => checkAccrualLimits({ config: { maxPerDay: 5 }, rewards, counter: "stamps", balance: 0, amount: 5, history: old, now })).not.toThrow();
  });

  it("reports the first violation in protocol order", () => {
    const history = [{ amount: 5, createdAt: now - min }];
    const err = fail({ config: { maxPerOperation: 1, cooldownMinutes: 10, maxPerDay: 5 }, balance: 6, amount: 2, history });
    expect(err.details["limit"]).toBe("maxPerOperation");
    expect(fail({ config: { cooldownMinutes: 10, maxPerDay: 5 }, balance: 6, amount: 1, history }).details["limit"]).toBe("carryOver");
    expect(fail({ config: { cooldownMinutes: 10, maxPerDay: 5 }, balance: 0, amount: 1, history }).details["limit"]).toBe("cooldownMinutes");
  });
});
