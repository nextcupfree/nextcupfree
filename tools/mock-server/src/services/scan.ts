// Guest scan of a Register code: device, Customer, 60-second dedupe, scan.created.
import type { App } from "../app.ts";
import { registerChannel } from "../events/hub.ts";
import { deviceCookie, setCookie } from "../platform/cookies.ts";
import { effectivePlan } from "../models/plan.ts";
import { notFound } from "../platform/errors.ts";
import { newId, newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { DeviceRec, S, ScanRec } from "../store/store.ts";
import { timeZoneOf } from "./broadcasts.ts";
import { createCustomer } from "./customers.ts";
import { feedScan, guestCustomer, program, programsFor, publicBusiness, scan as scanView } from "./views.ts";

const log = logger("scan");
const dedupeMs = 60_000;

/** A new anonymous guest with one device; returns the device and its cookie. */
export function newGuestDevice(app: App, secure: boolean): { device: DeviceRec; cookie: string } {
  const now = app.clock.now();
  const guestId = newId("gst");
  app.store.guests.set(guestId, { id: guestId, passkeys: [], createdAt: now });
  const device: DeviceRec = { id: newId("dev"), token: newToken(32), guestId, createdAt: now };
  app.store.devices.set(device.token, device);
  log.info("guest created", { guestId, deviceId: device.id });
  return { device, cookie: setCookie(deviceCookie, device.token, secure) };
}

export function guestScan(
  app: App,
  existing: DeviceRec | undefined,
  registerCode: string,
  secure: boolean,
): { result: S["GuestScanResult"]; cookies: string[] } {
  const register = [...app.store.registers.values()].find((r) => r.code === registerCode && !r.archived);
  if (!register) throw notFound("register code");
  const business = app.store.businesses.get(register.businessId);
  if (!business) throw notFound("business");

  const cookies: string[] = [];
  let device = existing;
  if (!device) {
    const created = newGuestDevice(app, secure);
    device = created.device;
    cookies.push(created.cookie);
  }
  const now = app.clock.now();
  app.limiters.scan.hit(device.id, now);

  const customer = app.store.customerOf(device.guestId, business.id) ?? createCustomer(app, device.guestId, business, register);
  customer.lastSeenAt = now;

  const deviceId = device.id;
  const repeat = [...app.store.scans.values()].find((s) => s.deviceId === deviceId && s.registerId === register.id && now - s.scannedAt < dedupeMs);
  let rec: ScanRec;
  if (repeat) {
    repeat.scannedAt = now;
    rec = repeat;
    log.info("scan repeated", { id: rec.id, registerId: register.id });
  } else {
    rec = { id: newId("scn"), businessId: business.id, registerId: register.id, customerId: customer.id, deviceId, marker: customer.marker, scannedAt: now, createdAt: now };
    app.store.scans.set(rec.id, rec);
    log.info("scan created", { id: rec.id, registerId: register.id, customerId: customer.id });
  }
  app.hub.publish(registerChannel(register.id), "scan.created", feedScan(app, rec));

  return {
    result: {
      scan: scanView(rec),
      customer: guestCustomer(app, customer),
      business: publicBusiness(business, app.clock.now()),
      programs: programsFor(app, business.id, register.locationId).map((p) => program(p, "guest", effectivePlan(business, app.clock.now()), timeZoneOf(app, customer.id))),
    },
    cookies,
  };
}
