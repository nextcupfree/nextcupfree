import { stubChromeIntl } from "@nextcupfree/ui/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { business } from "../test-utils.tsx";
import { broadcastScheduled, broadcastSegments, broadcastsFeature, formatPrice, hasFeature, offerPeriod, paidDaysLeft, remindersFeature, surveysFeature, trialDaysLeft } from "./plan.ts";

// Chrome has no Kazakh and Uzbek number data.
let restore: () => void;
beforeEach(() => {
  restore = stubChromeIntl();
});
afterEach(() => restore());

describe("hasFeature", () => {
  it("is false on the free plan", () => {
    expect(hasFeature(business, broadcastSegments)).toBe(false);
    expect(hasFeature(business, broadcastScheduled)).toBe(false);
  });

  it("reads the plan features", () => {
    const paid = { plan: { ...business.plan, features: [broadcastSegments] } };
    expect(hasFeature(paid, "broadcasts.segments")).toBe(true);
    expect(hasFeature(paid, "broadcasts.scheduled")).toBe(false);
  });

  it("names the paid Broadcasts and Reminders", () => {
    expect(broadcastsFeature).toBe("broadcasts");
    expect(remindersFeature).toBe("reminders");
    expect(surveysFeature).toBe("surveys");
  });
});

describe("trialDaysLeft", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const day = 24 * 60 * 60 * 1000;

  it("rounds a started day up", () => {
    expect(trialDaysLeft({ status: "active", endsAt: new Date(now + 14 * day).toISOString() }, now)).toBe(14);
    expect(trialDaysLeft({ status: "active", endsAt: new Date(now + 13 * day + 1).toISOString() }, now)).toBe(14);
    expect(trialDaysLeft({ status: "active", endsAt: new Date(now + 60_000).toISOString() }, now)).toBe(1);
  });

  it("is undefined outside an active Trial", () => {
    expect(trialDaysLeft({ status: "available" }, now)).toBeUndefined();
    expect(trialDaysLeft({ status: "ended", endsAt: new Date(now - day).toISOString() }, now)).toBeUndefined();
    expect(trialDaysLeft({ status: "unavailable" }, now)).toBeUndefined();
    expect(trialDaysLeft({ status: "active", endsAt: new Date(now).toISOString() }, now)).toBeUndefined();
  });
});

describe("paidDaysLeft", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const day = 24 * 60 * 60 * 1000;

  it("rounds a started day up while the Paid period lasts", () => {
    expect(paidDaysLeft({ status: "active", endsAt: new Date(now + 30 * day).toISOString() }, now)).toBe(30);
    expect(paidDaysLeft({ status: "active", endsAt: new Date(now + 6 * day + 1).toISOString() }, now)).toBe(7);
  });

  it("is undefined when there is no Paid period", () => {
    expect(paidDaysLeft({ status: "none" }, now)).toBeUndefined();
    expect(paidDaysLeft({ status: "ended", endsAt: new Date(now - day).toISOString() }, now)).toBeUndefined();
    expect(paidDaysLeft({ status: "active", endsAt: new Date(now).toISOString() }, now)).toBeUndefined();
  });
});

describe("formatPrice", () => {
  const plain = (s: string) => s.replace(/\s/g, " ");

  it("shows whole rubles from kopecks", () => {
    expect(plain(formatPrice({ amount: 99000, currency: "RUB" }, "ru"))).toBe("990 ₽");
    expect(plain(formatPrice({ amount: 990000, currency: "RUB" }, "ru"))).toBe("9 900 ₽");
  });

  it.each([
    ["en", "9,900 ₽"],
    ["kk", "9 900 ₽"],
    ["uz", "9 900 ₽"],
    ["de", "9.900 ₽"],
  ] as const)("formats the price for %s: %s", (locale, text) => {
    expect(plain(formatPrice({ amount: 990000, currency: "RUB" }, locale))).toBe(text);
  });
});

describe("offerPeriod", () => {
  it("names a month and a year, other offers by days", () => {
    expect(offerPeriod({ id: "month", days: 30 })).toBe("month");
    expect(offerPeriod({ id: "year", days: 365 })).toBe("year");
    expect(offerPeriod({ id: "week", days: 7 })).toBe(7);
  });
});
