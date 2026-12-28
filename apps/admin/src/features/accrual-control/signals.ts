// Accrual signals: Accruals of Cashiers that the Owner may want to ask about. A signal is a reason to check,
// not proof of a mistake. Pure functions over the rows of `load-signals.ts`.

/** Accruals of one Cashier to one Customer in one Program: this many in a day … */
export const manyInDay = 3;
/** … or in 7 days in a row. A guest who comes every day gives 7. */
export const manyInWeek = 8;
const weekDays = 7;

const minuteMs = 60_000;
/** The Scan feed of a Register keeps Scans this long, so an Accrual normally follows its Scan sooner. */
export const scanBeforeMinutes = 30;
/** A repeat Scan moves the time of the first one, so a Scan can look later than its Accrual. */
const scanAfterMinutes = 5;
export const scanBeforeMs = scanBeforeMinutes * minuteMs;
const scanAfterMs = scanAfterMinutes * minuteMs;

export type Accrual = { id: string; staffId: string; customerId: string; programId: string; at: number };
export type Scan = { customerId: string; at: number };

export type ManyToOneSignal = {
  staffId: string;
  customerId: string;
  programId: string;
  mostInDay: number;
  /** Most Accruals within 7 calendar days in a row. */
  mostInWeek: number;
  /** The Accruals of the days that made the signal, newest first. */
  accruals: Accrual[];
};

export type WithoutScanSignal = {
  staffId: string;
  /** All Accruals of the Cashier in the period. */
  total: number;
  /** Those without a Scan of the Customer around them, newest first. */
  accruals: Accrual[];
};

const newestFirst = (a: Accrual, b: Accrual) => b.at - a.at;

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}

/** The number of the local calendar day; neighbouring days differ by one. */
function dayNumberIn(timeZone: string): (at: number) => number {
  const format = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" });
  return (at) => {
    const parts = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, Number(p.value)]));
    return Date.UTC(parts["year"] ?? 0, (parts["month"] ?? 1) - 1, parts["day"] ?? 1) / (24 * 60 * minuteMs);
  };
}

/** Many Accruals of one Cashier to one Customer, the most first. */
export function findManyToOne(accruals: readonly Accrual[], timeZone: string): ManyToOneSignal[] {
  const dayOf = dayNumberIn(timeZone);
  const signals: ManyToOneSignal[] = [];
  // Per Program: one visit may give an Accrual in two of them.
  for (const group of groupBy(accruals, (a) => JSON.stringify([a.staffId, a.customerId, a.programId]))) {
    const first = group[0];
    if (!first || group.length < manyInDay) continue;
    const perDay = new Map<number, number>();
    for (const a of group) perDay.set(dayOf(a.at), (perDay.get(dayOf(a.at)) ?? 0) + 1);

    let mostInDay = 0;
    let mostInWeek = 0;
    const reported = new Set<number>();
    for (const [day, count] of perDay) {
      const week = Array.from({ length: weekDays }, (_, i) => day + i);
      const inWeek = week.reduce((sum, d) => sum + (perDay.get(d) ?? 0), 0);
      mostInDay = Math.max(mostInDay, count);
      mostInWeek = Math.max(mostInWeek, inWeek);
      if (count >= manyInDay) reported.add(day);
      if (inWeek >= manyInWeek) for (const d of week) reported.add(d);
    }
    if (reported.size === 0) continue;
    const { staffId, customerId, programId } = first;
    signals.push({ staffId, customerId, programId, mostInDay, mostInWeek, accruals: group.filter((a) => reported.has(dayOf(a.at))).sort(newestFirst) });
  }
  return signals.sort((a, b) => b.accruals.length - a.accruals.length);
}

/** Accruals without a Scan of the Customer around them, per Cashier, the most first. */
export function findWithoutScan(accruals: readonly Accrual[], scans: readonly Scan[]): WithoutScanSignal[] {
  const scansOf = new Map(groupBy(scans, (s) => s.customerId).map((group) => [group[0]?.customerId, group.map((s) => s.at)]));
  const hasScan = ({ customerId, at }: Accrual) => (scansOf.get(customerId) ?? []).some((scan) => scan >= at - scanBeforeMs && scan <= at + scanAfterMs);
  return groupBy(accruals, (a) => a.staffId)
    .map((group) => ({ staffId: group[0]?.staffId ?? "", total: group.length, accruals: group.filter((a) => !hasScan(a)).sort(newestFirst) }))
    .filter((signal) => signal.accruals.length > 0)
    .sort((a, b) => b.accruals.length - a.accruals.length);
}
