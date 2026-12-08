import { describe, expect, it } from "vitest";
import { isTimeZone, localSeconds, startOf } from "./zoned-time.ts";

const at = (iso: string) => Date.parse(iso);
const iso = (ms: number) => new Date(ms).toISOString();

describe("startOf", () => {
  it("truncates in UTC", () => {
    const t = at("2026-12-09T13:45:12.345Z"); // a Wednesday
    expect(iso(startOf(t, "hour", "UTC"))).toBe("2026-12-09T13:00:00.000Z");
    expect(iso(startOf(t, "day", "UTC"))).toBe("2026-12-09T00:00:00.000Z");
    expect(iso(startOf(t, "week", "UTC"))).toBe("2026-12-07T00:00:00.000Z");
    expect(iso(startOf(t, "month", "UTC"))).toBe("2026-12-01T00:00:00.000Z");
  });

  it("uses local midnight of the time zone", () => {
    // 23:30 in Moscow (UTC+3) is 20:30 UTC of the same day
    expect(iso(startOf(at("2026-12-09T20:30:00Z"), "day", "Europe/Moscow"))).toBe("2026-12-08T21:00:00.000Z");
    // 00:30 in Moscow is 21:30 UTC of the previous day
    expect(iso(startOf(at("2026-12-09T21:30:00Z"), "day", "Europe/Moscow"))).toBe("2026-12-09T21:00:00.000Z");
    expect(iso(startOf(at("2026-12-09T15:00:00Z"), "day", "Asia/Vladivostok"))).toBe("2026-12-09T14:00:00.000Z");
  });

  it("starts weeks on Monday in the time zone", () => {
    // Monday 01:00 in Moscow is still Sunday in UTC
    expect(iso(startOf(at("2026-12-06T22:00:00Z"), "week", "Europe/Moscow"))).toBe("2026-12-06T21:00:00.000Z");
    expect(iso(startOf(at("2026-12-06T22:00:00Z"), "week", "UTC"))).toBe("2026-11-30T00:00:00.000Z");
    // Sunday is the last day of the week
    expect(iso(startOf(at("2026-12-13T12:00:00Z"), "week", "UTC"))).toBe("2026-12-07T00:00:00.000Z");
  });

  it("starts months on the first local day", () => {
    expect(iso(startOf(at("2026-11-30T22:00:00Z"), "month", "Europe/Moscow"))).toBe("2026-11-30T21:00:00.000Z");
  });

  it("handles a time zone with a half-hour offset", () => {
    expect(iso(startOf(at("2026-12-09T10:10:00Z"), "hour", "Asia/Kolkata"))).toBe("2026-12-09T09:30:00.000Z");
  });

  it("follows daylight saving time", () => {
    // Berlin switches from UTC+1 to UTC+2 on 2026-03-29 at 02:00 local time
    expect(iso(startOf(at("2026-03-29T12:00:00Z"), "day", "Europe/Berlin"))).toBe("2026-03-28T23:00:00.000Z");
    expect(iso(startOf(at("2026-03-30T12:00:00Z"), "day", "Europe/Berlin"))).toBe("2026-03-29T22:00:00.000Z");
    expect(iso(startOf(at("2026-03-29T12:00:00Z"), "week", "Europe/Berlin"))).toBe("2026-03-22T23:00:00.000Z");
  });
});

describe("localSeconds", () => {
  it("counts seconds since local midnight", () => {
    expect(localSeconds(at("2026-12-09T20:30:15Z"), "Europe/Moscow")).toBe(23 * 3600 + 30 * 60 + 15);
  });
});

describe("isTimeZone", () => {
  it("accepts IANA names and refuses others", () => {
    expect(isTimeZone("Europe/Moscow")).toBe(true);
    expect(isTimeZone("UTC")).toBe(true);
    expect(isTimeZone("Mars/Olympus")).toBe(false);
    expect(isTimeZone("")).toBe(false);
  });
});
