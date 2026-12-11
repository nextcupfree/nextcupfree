// Who is calling: staff session, guest device, and what they may touch.
import type { App } from "../app.ts";
import type { Viewer } from "../models/attrs.ts";
import { deviceCookie, staffCookie, staffSessionMaxAge } from "../platform/cookies.ts";
import { forbidden, notFound, unauthenticated } from "../platform/errors.ts";
import type { Ctx } from "../platform/http.ts";
import { logger } from "../platform/log.ts";
import type { BusinessRec, CustomerRec, DeviceRec, GuestRec, ProgramRec, RegisterRec, StaffRec } from "../store/store.ts";

const log = logger("access");

export type StaffCaller = { staff: StaffRec; business: BusinessRec; viewer: Viewer };
export type GuestCaller = { guest: GuestRec; device: DeviceRec };

export function maybeStaff(ctx: Ctx): StaffCaller | undefined {
  const token = ctx.cookies[staffCookie];
  if (token === undefined) return undefined;
  const session = ctx.app.store.sessions.get(token);
  if (session && ctx.app.clock.now() - session.createdAt >= staffSessionMaxAge * 1000) {
    ctx.app.store.sessions.delete(token);
    log.debug("staff session expired", { staffId: session.staffId });
    return undefined;
  }
  const staff = session && ctx.app.store.staff.get(session.staffId);
  const business = staff && ctx.app.store.businesses.get(staff.businessId);
  if (!staff || !business) return undefined;
  return { staff, business, viewer: staff.role };
}

/** The signed-in staff member; UNAUTHENTICATED otherwise. */
export function staffOf(ctx: Ctx): StaffCaller {
  const caller = maybeStaff(ctx);
  if (!caller) throw unauthenticated();
  return caller;
}

/** The signed-in Owner; FORBIDDEN for a Cashier. */
export function ownerOf(ctx: Ctx): StaffCaller {
  const caller = staffOf(ctx);
  if (caller.staff.role !== "owner") throw forbidden("owner only");
  return caller;
}

export function maybeDevice(ctx: Ctx): DeviceRec | undefined {
  const token = ctx.cookies[deviceCookie];
  return token === undefined ? undefined : ctx.app.store.devices.get(token);
}

export function maybeGuest(ctx: Ctx): GuestCaller | undefined {
  const device = maybeDevice(ctx);
  const guest = device && ctx.app.store.guests.get(device.guestId);
  return device && guest ? { guest, device } : undefined;
}

/** The guest of the device cookie; UNAUTHENTICATED otherwise. */
export function guestOf(ctx: Ctx): GuestCaller {
  const caller = maybeGuest(ctx);
  if (!caller) throw unauthenticated("no guest device");
  return caller;
}

/** Whether a Cashier works in this location (no locationIds means all). */
export function worksIn(staff: StaffRec, locationId: string): boolean {
  return staff.role === "owner" || staff.locationIds === undefined || staff.locationIds.includes(locationId);
}

/** A register of the caller's business; FORBIDDEN for a Cashier of other locations. */
export function registerFor(app: App, caller: StaffCaller, registerId: string): RegisterRec {
  const register = app.store.registers.get(registerId);
  if (!register || register.archived || register.businessId !== caller.business.id) throw notFound("register");
  if (!worksIn(caller.staff, register.locationId)) throw forbidden("register of another location");
  return register;
}

export function customerFor(app: App, businessId: string, customerId: string): CustomerRec {
  const customer = app.store.customers.get(customerId);
  if (!customer || customer.businessId !== businessId) throw notFound("customer");
  return customer;
}

export function programFor(app: App, businessId: string, programId: string): ProgramRec {
  const program = app.store.programs.get(programId);
  if (!program || program.businessId !== businessId) throw notFound("program");
  return program;
}

/** Whether a Cashier limited to locations sees this Customer (scanned or served at one of them). */
export function cashierSeesCustomer(app: App, staff: StaffRec, customer: CustomerRec): boolean {
  if (staff.role === "owner" || staff.locationIds === undefined) return true;
  const mine = new Set(app.store.activeRegisters(staff.businessId).filter((r) => worksIn(staff, r.locationId)).map((r) => r.id));
  for (const s of app.store.scans.values()) if (s.customerId === customer.id && mine.has(s.registerId)) return true;
  for (const o of app.store.operations.values()) if (o.customerId === customer.id && o.registerId && mine.has(o.registerId)) return true;
  return false;
}
