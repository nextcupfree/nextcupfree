import { describe, expect, it } from "vitest";
import type { QueryResult } from "../../shared/types.ts";
import {
  average,
  byDayPart,
  byWeekday,
  foldHours,
  foldPlaces,
  foldRatings,
  foldReasons,
  foldTrend,
  hourQueries,
  isFew,
  lowQueries,
  lowShare,
  highShare,
  participationQueries,
  participation,
  placeQuery,
  ratingsQuery,
  readScope,
  reasonsQuery,
  relativeChange,
  difference,
  tallyOf,
  trendQuery,
} from "./stats.ts";

const result = (rows: unknown[][]): QueryResult => ({ columns: [], rows, truncated: false });
const created = (from: string, to?: string) => [
  { field: "createdAt", op: "gte", value: from },
  ...(to ? [{ field: "createdAt", op: "lt", value: to }] : []),
];

describe("readScope", () => {
  it("reads the period and the Location of the URL", () => {
    expect(readScope(new URLSearchParams("period=90&location=loc_1"))).toEqual({ period: 90, locationId: "loc_1" });
    expect(readScope(new URLSearchParams(""))).toEqual({ period: 30 });
    expect(readScope(new URLSearchParams("period=45&location=a%20b"))).toEqual({ period: 30 });
  });
});

describe("queries", () => {
  it("ask for the period and for the same time before it", () => {
    expect(ratingsQuery({ period: 30 })).toEqual({ dataset: "feedback", dimensions: ["rating"], measures: ["count"], filters: created("-30d") });
    expect(ratingsQuery({ period: 30 }, true).filters).toEqual(created("-60d", "-30d"));
    expect(ratingsQuery({ period: 7, locationId: "loc_1" }).filters).toEqual([...created("-7d"), { field: "locationId", op: "eq", value: "loc_1" }]);
  });

  it("compare guests with a purchase only with guests served by someone", () => {
    const { rated, bought } = participationQueries({ period: 7 });
    expect(rated).toMatchObject({ dataset: "feedback", measures: ["countDistinct:customerId"], filters: [...created("-7d"), { field: "staffId", op: "exists" }] });
    expect(bought).toMatchObject({ dataset: "operations", measures: ["countDistinct:customerId"], filters: [...created("-7d"), { field: "kind", op: "eq", value: "accrual" }] });
  });

  it.each([
    [7, "day"],
    [30, "day"],
    [90, "week"],
    [365, "month"],
  ] as const)("a trend of %d days goes by %s", (period, grain) => {
    expect(trendQuery({ period })).toMatchObject({ dimensions: ["createdAt"], measures: ["count", "sum:rating"], timeGrain: grain });
  });

  it("never ask for an average", () => {
    const scope = { period: 365, locationId: "loc_1" } as const;
    const { all, low } = hourQueries(scope);
    const { total, resolved } = lowQueries(scope);
    const queries = [ratingsQuery(scope), trendQuery(scope), reasonsQuery(scope), placeQuery("staffId", scope), all, low, total, resolved];
    expect(JSON.stringify(queries)).not.toContain("avg:");
    for (const q of queries) expect(q.filters).toContainEqual({ field: "locationId", op: "eq", value: "loc_1" });
    expect(all.timeGrain).toBe("hour");
    expect(low.filters).toContainEqual({ field: "rating", op: "lte", value: 3 });
    expect(resolved.filters).toContainEqual({ field: "resolvedAt", op: "exists" });
  });
});

describe("totals", () => {
  it("come from the counts by rating", () => {
    const counts = foldRatings(result([[1, 1], [3, 2], [5, 7]]));
    expect(counts).toEqual([1, 0, 2, 0, 7]);
    const tally = tallyOf(counts);
    expect(tally).toEqual({ count: 10, sum: 42, low: 3 });
    expect(average(tally)).toBe(4.2);
    expect(lowShare(tally)).toBe(0.3);
    expect(highShare(tally)).toBe(0.7);
  });

  it("of an empty period are unknown, not zero", () => {
    const tally = tallyOf(foldRatings(result([])));
    expect([average(tally), lowShare(tally), highShare(tally)]).toEqual([null, null, null]);
    expect(isFew(tally)).toBe(false);
    expect(isFew({ count: 4, sum: 20, low: 0 })).toBe(true);
    expect(isFew({ count: 5, sum: 25, low: 0 })).toBe(false);
  });

  it("have no change against an empty previous period", () => {
    expect(difference(4.5, null)).toBeNull();
    expect(difference(null, 4.5)).toBeNull();
    expect(difference(4.5, 4)).toBe(0.5);
    expect(relativeChange(10, 0)).toBeNull();
    expect(relativeChange(0, 10)).toBe(-1);
    expect(relativeChange(15, 10)).toBe(0.5);
  });

  it("take at most every guest with a purchase", () => {
    expect(participation(result([[3]]), result([[12]]))).toBe(0.25);
    expect(participation(result([[3]]), result([[2]]))).toBe(1);
    expect(participation(result([[0]]), result([[0]]))).toBeNull();
  });
});

describe("foldTrend", () => {
  const moscow = "Europe/Moscow";

  it("fills days without Feedback with no average", () => {
    const points = foldTrend(result([["2026-12-09T21:00:00Z", 2, 9]]), { period: 7 }, Date.parse("2026-12-12T10:00:00Z"), moscow);
    expect(points.map((p) => p.date)).toEqual(["2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
    expect(points[5]).toEqual({ date: "2026-12-10", count: 2, average: 4.5 });
    expect(points[4]).toEqual({ date: "2026-12-09", count: 0, average: null });
  });

  it("starts weeks on Monday and months on the first", () => {
    const weeks = foldTrend(result([["2026-12-06T21:00:00Z", 1, 5]]), { period: 90 }, Date.parse("2026-12-12T10:00:00Z"), moscow);
    expect(weeks[0]?.date).toBe("2026-09-07");
    expect(weeks.at(-1)).toEqual({ date: "2026-12-07", count: 1, average: 5 });
    expect(weeks).toHaveLength(14);
    const months = foldTrend(result([]), { period: 365 }, Date.parse("2026-12-12T10:00:00Z"), moscow);
    expect(months.map((m) => m.date)).toEqual(["2025-12-01", ...Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}-01`)]);
  });

  it("has every day once when clocks change", () => {
    // Berlin: 25 hours on 2026-10-25, 23 hours on 2026-03-29.
    for (const [now, day] of [["2026-10-27T10:00:00Z", "2026-10-25"], ["2026-03-31T10:00:00Z", "2026-03-29"]] as const) {
      const dates = foldTrend(result([]), { period: 7 }, Date.parse(now), "Europe/Berlin").map((p) => p.date);
      expect(new Set(dates).size).toBe(8);
      expect(dates).toContain(day);
    }
    const back = foldTrend(result([["2026-10-24T22:00:00Z", 1, 3], ["2026-10-25T23:00:00Z", 1, 5]]), { period: 7 }, Date.parse("2026-10-27T10:00:00Z"), "Europe/Berlin");
    expect(back.filter((p) => p.count > 0)).toEqual([{ date: "2026-10-25", count: 1, average: 3 }, { date: "2026-10-26", count: 1, average: 5 }]);
  });

  it("keeps a bucket outside the expected days (the server's clock is ahead)", () => {
    const points = foldTrend(result([["2026-12-20T21:00:00Z", 1, 4]]), { period: 7 }, Date.parse("2026-12-12T10:00:00Z"), moscow);
    expect(points.at(-1)).toEqual({ date: "2026-12-21", count: 1, average: 4 });
  });
});

describe("hours", () => {
  it("fold into weekdays and parts of the day in the time zone", () => {
    // 2026-12-11 is a Friday. Moscow is UTC+3.
    const all = result([
      ["2026-12-11T02:00:00Z", 2, 10], // Friday 05:00, night
      ["2026-12-11T03:00:00Z", 1, 1], // Friday 06:00, morning
      ["2026-12-11T08:00:00Z", 1, 4], // Friday 11:00, day
      ["2026-12-11T13:00:00Z", 1, 4], // Friday 16:00, evening
      ["2026-12-11T19:00:00Z", 1, 2], // Friday 22:00, night
      ["2026-12-11T21:00:00Z", 1, 5], // Saturday 00:00, night
    ]);
    const low = result([["2026-12-11T03:00:00Z", 1], ["2026-12-11T19:00:00Z", 1]]);
    const hours = foldHours(all, low, "Europe/Moscow");
    const weekdays = byWeekday(hours);
    expect(weekdays.map((w) => w.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(weekdays[4]).toEqual({ weekday: 5, count: 6, sum: 21, low: 2 });
    expect(weekdays[5]).toEqual({ weekday: 6, count: 1, sum: 5, low: 0 });
    expect(weekdays[0]).toEqual({ weekday: 1, count: 0, sum: 0, low: 0 });
    expect(byDayPart(hours)).toEqual([
      { part: "morning", count: 1, sum: 1, low: 1 },
      { part: "day", count: 1, sum: 4, low: 0 },
      { part: "evening", count: 1, sum: 4, low: 0 },
      { part: "night", count: 4, sum: 17, low: 1 },
    ]);
  });

  it("use local hours of a half-hour time zone and of a day with a repeated hour", () => {
    const kolkata = foldHours(result([["2026-12-11T00:30:00Z", 1, 5]]), result([]), "Asia/Kolkata");
    expect(byDayPart(kolkata)[0]).toMatchObject({ part: "morning", count: 1 });
    // Berlin, 2026-10-25: 02:00 comes twice, both on Sunday night.
    const berlin = foldHours(result([["2026-10-25T00:00:00Z", 1, 5], ["2026-10-25T01:00:00Z", 1, 3]]), result([]), "Europe/Berlin");
    expect(byWeekday(berlin)[6]).toEqual({ weekday: 7, count: 2, sum: 8, low: 0 });
    expect(byDayPart(berlin)[3]).toMatchObject({ part: "night", count: 2 });
  });

  it("match low ratings by the instant, however it is written", () => {
    const hours = foldHours(result([["2026-12-11T03:00:00Z", 1, 1]]), result([["2026-12-11T06:00:00+03:00", 1]]), "Europe/Moscow");
    expect(byWeekday(hours)[4]).toMatchObject({ count: 1, low: 1 });
  });
});

describe("foldReasons", () => {
  it("splits praise and complaints, the most frequent first, ties in the protocol order", () => {
    const { praise, complaints } = foldReasons(result([["price", 2, 1], ["price", 3, 1], ["service", 5, 4], ["speed", 1, 5], ["taste", 3, 2], ["taste", 4, 1], ["music", 1, 9]]));
    expect(complaints).toEqual([{ reason: "speed", count: 5 }, { reason: "taste", count: 2 }, { reason: "price", count: 2 }]);
    expect(praise).toEqual([{ reason: "service", count: 4 }, { reason: "taste", count: 1 }]);
    expect(foldReasons(result([]))).toEqual({ praise: [], complaints: [] });
  });
});

describe("foldPlaces", () => {
  it("puts the lowest average first and rows with few ratings last, unknown ids included", () => {
    const rows = foldPlaces(result([["loc_a", 5, 6], ["loc_b", 2, 3], ["loc_b", 5, 3], ["loc_c", 1, 2], [null, 4, 5]]));
    expect(rows).toEqual([
      { id: "loc_b", count: 6, sum: 21, low: 3 },
      { id: null, count: 5, sum: 20, low: 0 },
      { id: "loc_a", count: 6, sum: 30, low: 0 },
      { id: "loc_c", count: 2, sum: 2, low: 2 },
    ]);
  });

  it("puts more ratings first among equal averages", () => {
    expect(foldPlaces(result([["a", 4, 5], ["b", 4, 9]])).map((r) => r.id)).toEqual(["b", "a"]);
  });
});
