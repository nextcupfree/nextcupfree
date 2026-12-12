// The model of `/feedback/stats`: report queries of a period and folding of their rows. Averages are always
// folded from counts and sums: an average of averages would weigh a quiet hour like a busy one.
import type { FeedbackReason } from "@nextcupfree/sdk";
import type { Query, QueryFilter, QueryResult } from "../../shared/types.ts";
import { isEntityId, maxLowRating } from "./filters.ts";

export const statsPeriods = [7, 30, 90, 365] as const;
export type StatsPeriod = (typeof statsPeriods)[number];
export type StatsScope = { period: StatsPeriod; locationId?: string };

/** In the protocol order. */
const reasonOrder = ["taste", "service", "speed", "cleanliness", "atmosphere", "price"] as const satisfies readonly FeedbackReason[];
const dayParts = ["morning", "day", "evening", "night"] as const;
/** Below this many ratings an average says little. */
const fewRatings = 5;
const dayMs = 24 * 60 * 60 * 1000;

type Grain = "day" | "week" | "month";
const grainOf: Record<StatsPeriod, Grain> = { 7: "day", 30: "day", 90: "week", 365: "month" };

export type DayPart = (typeof dayParts)[number];
/** Number of ratings, their sum and how many of them are low. */
export type Tally = { count: number; sum: number; low: number };
export type TrendPoint = { date: string; count: number; average: number | null };
export type ReasonCount = { reason: FeedbackReason; count: number };
export type HourTally = Tally & { weekday: number; hour: number };

/** The period and the Location of the URL; unknown values are ignored. */
export function readScope(search: URLSearchParams): StatsScope {
  const period = statsPeriods.find((p) => String(p) === search.get("period")) ?? 30;
  const location = search.get("location");
  return isEntityId(location) ? { period, locationId: location } : { period };
}

export function periodGrain(period: StatsPeriod): Grain {
  return grainOf[period];
}

// Queries

function filtersOf({ period, locationId }: StatsScope, previous = false): QueryFilter[] {
  return [
    { field: "createdAt", op: "gte", value: `-${previous ? period * 2 : period}d` },
    ...(previous ? [{ field: "createdAt", op: "lt" as const, value: `-${period}d` }] : []),
    ...(locationId ? [{ field: "locationId", op: "eq" as const, value: locationId }] : []),
  ];
}

const lowOnly: QueryFilter = { field: "rating", op: "lte", value: maxLowRating };

/** Counts by rating; `previous` is the same number of days before the period. */
export function ratingsQuery(scope: StatsScope, previous = false): Query {
  return { dataset: "feedback", dimensions: ["rating"], measures: ["count"], filters: filtersOf(scope, previous) };
}

/** Guests who left Feedback after a purchase (it names a Cashier) and all guests with a purchase. */
export function participationQueries(scope: StatsScope, previous = false): { rated: Query; bought: Query } {
  const measures = ["countDistinct:customerId"];
  return {
    rated: { dataset: "feedback", measures, filters: [...filtersOf(scope, previous), { field: "staffId", op: "exists" }] },
    bought: { dataset: "operations", measures, filters: [...filtersOf(scope, previous), { field: "kind", op: "eq", value: "accrual" }] },
  };
}

export function trendQuery(scope: StatsScope): Query {
  return { dataset: "feedback", dimensions: ["createdAt"], measures: ["count", "sum:rating"], timeGrain: grainOf[scope.period], filters: filtersOf(scope) };
}

export function reasonsQuery(scope: StatsScope): Query {
  return { dataset: "feedbackReasons", dimensions: ["reason", "rating"], measures: ["count"], filters: filtersOf(scope) };
}

export function lowQueries(scope: StatsScope): { total: Query; resolved: Query } {
  const total: Query = { dataset: "feedback", measures: ["count"], filters: [...filtersOf(scope), lowOnly] };
  return { total, resolved: { ...total, filters: [...total.filters!, { field: "resolvedAt", op: "exists" }] } };
}

/** By hour: with the rating as a second dimension a year could exceed the row limit, so low ratings are asked apart. */
export function hourQueries(scope: StatsScope): { all: Query; low: Query } {
  const common = { dataset: "feedback", dimensions: ["createdAt"], timeGrain: "hour" } as const;
  return {
    all: { ...common, dimensions: [...common.dimensions], measures: ["count", "sum:rating"], filters: filtersOf(scope) },
    low: { ...common, dimensions: [...common.dimensions], measures: ["count"], filters: [...filtersOf(scope), lowOnly] },
  };
}

export function placeQuery(field: "locationId" | "staffId", scope: StatsScope): Query {
  return { dataset: "feedback", dimensions: [field, "rating"], measures: ["count"], filters: filtersOf(scope) };
}

// Totals

export function average({ count, sum }: Tally): number | null {
  return count === 0 ? null : sum / count;
}

export function lowShare({ count, low }: Tally): number | null {
  return count === 0 ? null : low / count;
}

export function highShare({ count, low }: Tally): number | null {
  return count === 0 ? null : (count - low) / count;
}

export function isFew({ count }: Tally): boolean {
  return count > 0 && count < fewRatings;
}

/** `null` when either side has no data. */
export function difference(current: number | null, previous: number | null): number | null {
  return current === null || previous === null ? null : current - previous;
}

/** The change as a share of the previous value; `null` after an empty period. */
export function relativeChange(current: number, previous: number): number | null {
  return previous === 0 ? null : (current - previous) / previous;
}

const numberAt = (row: readonly unknown[] | undefined, i: number): number => {
  const value = row?.[i];
  return typeof value === "number" ? value : 0;
};

/** Share of guests with a purchase who left Feedback. */
export function participation(rated: QueryResult, bought: QueryResult): number | null {
  const guests = numberAt(bought.rows[0], 0);
  // Feedback at the very start of a period can follow a purchase made just before it.
  return guests === 0 ? null : Math.min(1, numberAt(rated.rows[0], 0) / guests);
}

/** Counts of ratings 1…5. */
export function foldRatings({ rows }: QueryResult): number[] {
  const counts = [0, 0, 0, 0, 0];
  for (const row of rows) {
    const rating = numberAt(row, 0);
    if (rating >= 1 && rating <= counts.length) counts[rating - 1] = numberAt(row, 1);
  }
  return counts;
}

export function tallyOf(counts: readonly number[]): Tally {
  const tally: Tally = { count: 0, sum: 0, low: 0 };
  counts.forEach((count, i) => add(tally, { count, sum: count * (i + 1), low: i < maxLowRating ? count : 0 }));
  return tally;
}

function add(to: Tally, { count, sum, low }: Tally): void {
  to.count += count;
  to.sum += sum;
  to.low += low;
}

// Time

type LocalTime = { date: string; weekday: number; hour: number };

/** The local calendar date, weekday (1 is Monday) and hour of instants in a time zone. */
function localClock(timeZone: string): (at: number) => LocalTime {
  const format = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" });
  return (at) => {
    const parts = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, p.value]));
    const date = `${parts["year"]}-${parts["month"]}-${parts["day"]}`;
    return { date, weekday: new Date(date).getUTCDay() || 7, hour: Number(parts["hour"]) };
  };
}

const isoDate = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The first day of the bucket a calendar date belongs to. */
function bucketOf(date: string, grain: Grain): string {
  if (grain === "day") return date;
  if (grain === "month") return `${date.slice(0, 7)}-01`;
  const at = Date.parse(date);
  return isoDate(at - ((new Date(at).getUTCDay() || 7) - 1) * dayMs);
}

/** Every bucket of the period in order; one without Feedback has no average. */
export function foldTrend({ rows }: QueryResult, { period }: StatsScope, now: number, timeZone: string): TrendPoint[] {
  const local = localClock(timeZone);
  const grain = grainOf[period];
  const buckets = new Map<string, TrendPoint>();
  const last = Date.parse(local(now).date);
  for (let day = Date.parse(local(now - period * dayMs).date); day <= last; day += dayMs) {
    const date = bucketOf(isoDate(day), grain);
    if (!buckets.has(date)) buckets.set(date, { date, count: 0, average: null });
  }
  for (const row of rows) {
    const date = bucketOf(local(Date.parse(String(row[0]))).date, grain);
    const count = numberAt(row, 1);
    buckets.set(date, { date, count, average: count === 0 ? null : numberAt(row, 2) / count });
  }
  return [...buckets.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Hour buckets with their local weekday and hour. */
export function foldHours(all: QueryResult, low: QueryResult, timeZone: string): HourTally[] {
  const local = localClock(timeZone);
  const lows = new Map(low.rows.map((row) => [Date.parse(String(row[0])), numberAt(row, 1)]));
  return all.rows.map((row) => {
    const at = Date.parse(String(row[0]));
    const { weekday, hour } = local(at);
    return { weekday, hour, count: numberAt(row, 1), sum: numberAt(row, 2), low: lows.get(at) ?? 0 };
  });
}

/** Monday … Sunday, days without Feedback included. */
export function byWeekday(hours: readonly HourTally[]): (Tally & { weekday: number })[] {
  const days = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, count: 0, sum: 0, low: 0 }));
  for (const h of hours) add(days[h.weekday - 1]!, h);
  return days;
}

function partOf(hour: number): DayPart {
  if (hour < 6 || hour >= 22) return "night";
  if (hour < 11) return "morning";
  return hour < 16 ? "day" : "evening";
}

/** Morning 6–11, day 11–16, evening 16–22, night 22–6. */
export function byDayPart(hours: readonly HourTally[]): (Tally & { part: DayPart })[] {
  const parts = dayParts.map((part) => ({ part, count: 0, sum: 0, low: 0 }));
  for (const h of hours) add(parts.find((p) => p.part === partOf(h.hour))!, h);
  return parts;
}

// Categories

/** Reasons of high ratings are praise, of low ones complaints; the most frequent first. */
export function foldReasons({ rows }: QueryResult): { praise: ReasonCount[]; complaints: ReasonCount[] } {
  const side = (isSide: (rating: number) => boolean): ReasonCount[] =>
    reasonOrder
      .map((reason) => ({
        reason,
        count: rows.filter((row) => row[0] === reason && isSide(numberAt(row, 1))).reduce((sum, row) => sum + numberAt(row, 2), 0),
      }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
  return { praise: side((rating) => rating > maxLowRating), complaints: side((rating) => rating <= maxLowRating) };
}

/** Rows of `placeQuery`: the lowest average first, rows with few ratings last. */
export function foldPlaces({ rows }: QueryResult): (Tally & { id: string | null })[] {
  const places = new Map<string | null, Tally & { id: string | null }>();
  for (const row of rows) {
    const id = typeof row[0] === "string" ? row[0] : null;
    const rating = numberAt(row, 1);
    const count = numberAt(row, 2);
    const place = places.get(id) ?? { id, count: 0, sum: 0, low: 0 };
    add(place, { count, sum: rating * count, low: rating <= maxLowRating ? count : 0 });
    places.set(id, place);
  }
  return [...places.values()].sort((a, b) => Number(isFew(a)) - Number(isFew(b)) || a.sum / a.count - b.sum / b.count || b.count - a.count);
}
