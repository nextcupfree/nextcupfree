// Happy hour bonus of a staff accrual (docs/protocol.md «Счастливые часы», ADR-0013).
import type { App } from "../app.ts";
import { defaultTimeZone } from "../models/broadcast.ts";
import { happyHourBonus, matchWindow } from "../models/happy-hours.ts";
import { happyHoursFeature, hasFeature } from "../models/plan.ts";
import { localParts } from "../models/zoned-time.ts";
import { logger } from "../platform/log.ts";
import type { BusinessRec, CustomerRec, OperationRec, ProgramRec, RegisterRec } from "../store/store.ts";
import { type Bonus, writeBonus } from "./bonuses.ts";
import { timeZoneOf } from "./broadcasts.ts";
import { planOf } from "./views.ts";

const log = logger("happy-hours");

/**
 * The local time zone of an accrual: the register's Location; without a register, the Location of the
 * Customer's latest Scan; without a time zone, Moscow.
 */
export function accrualTimeZone(app: App, customer: CustomerRec, register: RegisterRec | undefined): { timeZone: string; source: string } {
  if (register) {
    const tz = app.store.locations.get(register.locationId)?.timezone;
    return tz ? { timeZone: tz, source: "register" } : { timeZone: defaultTimeZone, source: "default" };
  }
  return { timeZone: timeZoneOf(app, customer.id), source: "latestScan" };
}

/** After the `accrual` is written: its happy hour bonus when the plan has `happyHours` and a window matches. */
export function happyHourBonusOf(
  app: App,
  business: BusinessRec,
  program: ProgramRec,
  customer: CustomerRec,
  accrual: OperationRec,
  zone: { timeZone: string; source: string },
): Bonus | undefined {
  if (!program.happyHours) return undefined;
  const plan = planOf(app, business.id);
  if (!plan || !hasFeature(plan, happyHoursFeature)) {
    log.debug("no happy hour bonus: plan without happyHours", { programId: program.id });
    return undefined;
  }
  const local = localParts(accrual.createdAt, zone.timeZone);
  const minute = local.hour * 60 + local.minute;
  const windows = program.happyHours.windows;
  const window = matchWindow(windows, local.weekday, minute);
  const amount = window ? happyHourBonus(accrual.amount, window.bonusPercent) : 0;
  log.debug("happy hours", {
    programId: program.id,
    weekday: local.weekday,
    minute,
    timeZone: zone.timeZone,
    zoneSource: zone.source,
    window: window ? windows.indexOf(window) : null,
    percent: window?.bonusPercent ?? null,
    bonus: amount,
  });
  if (!window || amount <= 0) return undefined;
  const by = { ...(accrual.staffId ? { staffId: accrual.staffId } : {}), ...(accrual.registerId ? { registerId: accrual.registerId } : {}) };
  return writeBonus(app, program, customer, accrual.counter, "happyHour", amount, by);
}
