// Calendar days in a time zone, for rules that count days.
const dayMs = 24 * 60 * 60_000;

/** The number of the local calendar day; neighbouring days differ by one. */
export function dayNumberIn(timeZone: string): (at: number) => number {
  const format = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" });
  return (at) => {
    const parts = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, Number(p.value)]));
    return Date.UTC(parts["year"] ?? 0, (parts["month"] ?? 1) - 1, parts["day"] ?? 1) / dayMs;
  };
}
