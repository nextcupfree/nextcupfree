import { describe, expect, it } from "vitest";
import { defaultTimeZone, deliveryTime, isSegmentField } from "./broadcast.ts";
import { isTimeZone } from "./zoned-time.ts";

const at = (iso: string) => Date.parse(iso);
const iso = (ms: number) => new Date(ms).toISOString();

describe("deliveryTime", () => {
  // Europe/Moscow is UTC+3 all year.
  it.each([
    ["2030-01-10T09:00:00Z", "2030-01-10T09:00:00.000Z"], // 12:00 local: now
    ["2030-01-10T18:59:59Z", "2030-01-10T18:59:59.000Z"], // 21:59:59 local: still allowed
    ["2030-01-10T19:00:00Z", "2030-01-11T06:00:00.000Z"], // 22:00 local → next 09:00
    ["2030-01-10T20:30:15Z", "2030-01-11T06:00:00.000Z"], // 23:30:15 local → next 09:00
    ["2030-01-10T22:10:00Z", "2030-01-11T06:00:00.000Z"], // 01:10 local (after midnight) → 09:00 same local day
    ["2030-01-11T05:59:59Z", "2030-01-11T06:00:00.000Z"], // 08:59:59 local → 09:00
    ["2030-01-11T06:00:00Z", "2030-01-11T06:00:00.000Z"], // 09:00 local: allowed
  ])("moves %s to %s in Moscow", (from, expected) => {
    expect(iso(deliveryTime(at(from), "Europe/Moscow"))).toBe(expected);
  });

  it("uses the given time zone", () => {
    // 15:00 in Moscow is 22:00 in Vladivostok (UTC+10) → 09:00 there = 23:00Z.
    expect(iso(deliveryTime(at("2030-01-10T12:00:00Z"), "Asia/Vladivostok"))).toBe("2030-01-10T23:00:00.000Z");
    expect(iso(deliveryTime(at("2030-01-10T12:00:00Z"), "Europe/Moscow"))).toBe("2030-01-10T12:00:00.000Z");
  });

  it("drops milliseconds only when it shifts", () => {
    expect(deliveryTime(at("2030-01-10T09:00:00.250Z"), "Europe/Moscow")).toBe(at("2030-01-10T09:00:00.250Z"));
    expect(iso(deliveryTime(at("2030-01-10T19:00:00.250Z"), "Europe/Moscow"))).toBe("2030-01-11T06:00:00.000Z");
  });
});

describe("time zones", () => {
  it("accepts IANA names only", () => {
    expect(defaultTimeZone).toBe("Europe/Moscow");
    expect(isTimeZone("Asia/Vladivostok")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("")).toBe(false);
  });
});

describe("segment fields", () => {
  it.each(["id", "marker", "pushReady", "marketingConsent", "lastSeenAt", "createdAt", "attrs.owner.vip", "attrs.public.a.b"])("allows %s", (f) => {
    expect(isSegmentField(f)).toBe(true);
  });
  it.each(["balances", "balances.prg_1.stamps", "attrs", "attrs.owner", "attrs.secret.x", "guestId"])("refuses %s", (f) => {
    expect(isSegmentField(f)).toBe(false);
  });
});
