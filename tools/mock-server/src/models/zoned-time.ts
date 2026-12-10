// Wall-clock arithmetic in IANA time zones with Intl only (no time zone library).

export type TimeGrain = "hour" | "day" | "week" | "month";

type Parts = { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: number };

const formatters = new Map<string, Intl.DateTimeFormat>();
const weekdays: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
      hourCycle: "h23",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Local calendar parts of an instant; `weekday` is 1 (Monday) … 7 (Sunday). */
/** Local calendar parts of `ms` in a time zone. */
export function localParts(ms: number, timeZone: string): Parts {
  const parts = formatter(timeZone).formatToParts(ms);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: Number(part("year")),
    month: Number(part("month")),
    day: Number(part("day")),
    hour: Number(part("hour")),
    minute: Number(part("minute")),
    second: Number(part("second")),
    weekday: weekdays[part("weekday")] ?? 1,
  };
}

/** Offset of the time zone from UTC at an instant, in ms (local − UTC). */
function offsetAt(ms: number, timeZone: string): number {
  const p = localParts(ms, timeZone);
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return local - (ms - (ms % 1000));
}

/** The instant of a local wall-clock time; month and day may overflow like Date.UTC. */
function fromLocal(year: number, month: number, day: number, hour: number, timeZone: string): number {
  const wall = Date.UTC(year, month - 1, day, hour);
  let ms = wall - offsetAt(wall, timeZone);
  // The offset at the result may differ (daylight saving time); one more step settles it.
  ms = wall - offsetAt(ms, timeZone);
  return ms;
}

/** The instant of local midnight of a calendar date in a time zone; month and day may overflow like Date.UTC. */
export function localMidnight(year: number, month: number, day: number, timeZone: string): number {
  return fromLocal(year, month, day, 0, timeZone);
}

/** Seconds since local midnight at `ms` in a time zone. */
export function localSeconds(ms: number, timeZone: string): number {
  const p = localParts(ms, timeZone);
  return p.hour * 3600 + p.minute * 60 + p.second;
}

/** Start of the hour, day, week (Monday) or month that contains `ms`, in a time zone. */
export function startOf(ms: number, grain: TimeGrain, timeZone: string): number {
  const p = localParts(ms, timeZone);
  switch (grain) {
    case "hour": {
      // Truncate in UTC terms of the local offset so half-hour zones keep their minutes.
      const local = ms + offsetAt(ms, timeZone);
      const truncated = local - (((local % 3600_000) + 3600_000) % 3600_000);
      return truncated - offsetAt(ms, timeZone);
    }
    case "day":
      return fromLocal(p.year, p.month, p.day, 0, timeZone);
    case "week":
      return fromLocal(p.year, p.month, p.day - (p.weekday - 1), 0, timeZone);
    case "month":
      return fromLocal(p.year, p.month, 1, 0, timeZone);
  }
}

/** Whether a name is an IANA time zone known to the runtime. */
export function isTimeZone(name: string): boolean {
  if (name === "") return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
