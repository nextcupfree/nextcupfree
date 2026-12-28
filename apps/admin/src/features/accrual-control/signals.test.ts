import { describe, expect, it } from "vitest";
import { findManyToOne, findWithoutScan, type Accrual, type Scan } from "./signals.ts";

const zone = "Europe/Moscow";
let seq = 0;

/** An Accrual at a Moscow wall time. */
function accrual(local: string, overrides: Partial<Accrual> = {}): Accrual {
  return { id: `op_${++seq}`, staffId: "stf_1", customerId: "cus_1", programId: "prg_1", at: Date.parse(`${local}:00+03:00`), ...overrides };
}

const scan = (local: string, customerId = "cus_1"): Scan => ({ customerId, at: Date.parse(`${local}:00+03:00`) });

/** One Accrual a day at 09:00 from 1 December on. */
const daily = (days: number) => Array.from({ length: days }, (_, i) => accrual(`2026-12-${String(i + 1).padStart(2, "0")}T09:00`));

describe("findManyToOne", () => {
  it("reports 3 Accruals in a day, not 2", () => {
    const two = [accrual("2026-12-07T09:00"), accrual("2026-12-07T12:00")];
    expect(findManyToOne(two, zone)).toEqual([]);
    const three = [...two, accrual("2026-12-07T18:00")];
    expect(findManyToOne(three, zone)).toMatchObject([{ staffId: "stf_1", customerId: "cus_1", programId: "prg_1", mostInDay: 3, mostInWeek: 3 }]);
  });

  it("splits days at midnight of the business time zone", () => {
    // 23:30 and 00:30 in Moscow are the same UTC day.
    const night = [accrual("2026-12-07T23:00"), accrual("2026-12-07T23:30"), accrual("2026-12-08T00:30")];
    expect(findManyToOne(night, zone)).toEqual([]);
    expect(findManyToOne(night, "UTC")).toMatchObject([{ mostInDay: 3 }]);
  });

  it("leaves a daily regular out and reports the 8th Accrual within 7 days", () => {
    expect(findManyToOne(daily(14), zone)).toEqual([]);
    const eight = [...daily(7), accrual("2026-12-04T15:00")];
    expect(findManyToOne(eight, zone)).toMatchObject([{ mostInDay: 2, mostInWeek: 8 }]);
  });

  it("does not count a daily regular who comes a little earlier a week later", () => {
    expect(findManyToOne([...daily(7), accrual("2026-12-08T08:55")], zone)).toEqual([]);
  });

  it("counts Cashiers, Customers and Programs apart", () => {
    const at = "2026-12-07T09:00";
    expect(findManyToOne([accrual(at), accrual(at), accrual(at, { staffId: "stf_2" })], zone)).toEqual([]);
    expect(findManyToOne([accrual(at), accrual(at), accrual(at, { customerId: "cus_2" })], zone)).toEqual([]);
    expect(findManyToOne([accrual(at), accrual(at), accrual(at, { programId: "prg_2" }), accrual(at, { programId: "prg_2" })], zone)).toEqual([]);
  });

  it("keeps only the Accruals of the reported days, newest first", () => {
    const quiet = accrual("2026-11-01T09:00");
    const busy = [accrual("2026-12-07T09:00"), accrual("2026-12-07T10:00"), accrual("2026-12-07T11:00")];
    const [signal] = findManyToOne([quiet, ...busy], zone);
    expect(signal?.accruals.map((a) => a.id)).toEqual([busy[2]!.id, busy[1]!.id, busy[0]!.id]);
  });

  it("puts the signal with the most Accruals first", () => {
    const three = ["09", "10", "11"].map((h) => accrual(`2026-12-07T${h}:00`));
    const four = ["09", "10", "11", "12"].map((h) => accrual(`2026-12-07T${h}:00`, { customerId: "cus_2" }));
    expect(findManyToOne([...three, ...four], zone).map((s) => s.customerId)).toEqual(["cus_2", "cus_1"]);
  });
});

describe("findWithoutScan", () => {
  it("accepts a Scan 30 minutes before, not 31", () => {
    const a = accrual("2026-12-07T10:00");
    expect(findWithoutScan([a], [scan("2026-12-07T09:30")])).toEqual([]);
    expect(findWithoutScan([a], [scan("2026-12-07T09:29")])).toEqual([{ staffId: "stf_1", total: 1, accruals: [a] }]);
  });

  it("accepts a Scan up to 5 minutes after: a repeat Scan moves the time of the first one", () => {
    const a = accrual("2026-12-07T10:00");
    expect(findWithoutScan([a], [scan("2026-12-07T10:05")])).toEqual([]);
    expect(findWithoutScan([a], [scan("2026-12-07T10:06")])).toHaveLength(1);
  });

  it("does not depend on the order of Scans", () => {
    const a = accrual("2026-12-07T10:00");
    expect(findWithoutScan([a], [scan("2026-12-07T20:00"), scan("2026-12-07T09:50"), scan("2026-12-01T09:50")])).toEqual([]);
  });

  it("ignores Scans of another Customer", () => {
    expect(findWithoutScan([accrual("2026-12-07T10:00")], [scan("2026-12-07T10:00", "cus_2")])).toHaveLength(1);
  });

  it("counts the Cashier's Accruals and puts the largest number first", () => {
    const scanned = accrual("2026-12-07T10:00");
    const later = accrual("2026-12-07T15:00");
    const latest = accrual("2026-12-07T16:00");
    const other = accrual("2026-12-07T15:00", { staffId: "stf_2" });
    expect(findWithoutScan([scanned, other, later, latest], [scan("2026-12-07T10:00")])).toEqual([
      { staffId: "stf_1", total: 3, accruals: [latest, later] },
      { staffId: "stf_2", total: 1, accruals: [other] },
    ]);
  });
});
