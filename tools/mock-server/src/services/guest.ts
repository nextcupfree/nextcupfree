// Guest API: push subscription and consent, Guest code lookup, client attrs, data deletion.
import type { App } from "../app.ts";
import { registerChannel } from "../events/hub.ts";
import { visibleAttrs } from "../models/attrs.ts";
import { notFound } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import { passCodeLength } from "../models/wallet.ts";
import type { Attrs, CustomerRec, RegisterRec, S } from "../store/store.ts";
import { type GuestCaller, registerFor, type StaffCaller } from "./access.ts";
import { patchScope } from "./attrs.ts";
import { forgetBagCodes } from "./bag-codes.ts";
import { forgetClaims } from "./card-imports.ts";
import { deleteFeedbackOf } from "./feedback.ts";
import { deleteOffersOf } from "./offers.ts";
import { forfeitPacksOf } from "./packs.ts";
import { deleteResponsesOf } from "./surveys.ts";
import { forgetReferrals } from "./referrals.ts";
import { createCustomer, publishToGuest, publishToRegisters, recentRegisters } from "./customers.ts";
import { issueToken, peekToken } from "./tokens.ts";
import { cards, feedScan, guestCustomer, isPushReady, staffCustomer } from "./views.ts";
import { customerByPassCode, voidPassesOf } from "./wallet.ts";

const log = logger("guest");
const guestCodeTtlMs = 5 * 60 * 1000;

/** Runs a change and emits `customer.pushReady` for every Customer of the guest whose state flipped. */
export function trackPushReady(app: App, guestId: string, change: () => void): void {
  const before = new Map(app.store.customersOfGuest(guestId).map((c) => [c.id, isPushReady(app, c)]));
  change();
  for (const c of app.store.customersOfGuest(guestId)) {
    const now = isPushReady(app, c);
    if (before.get(c.id) === now) continue;
    log.info("push-ready changed", { customerId: c.id, pushReady: now });
    publishToRegisters(app, recentRegisters(app, c.id), "customer.pushReady", { customer: staffCustomer(app, c) });
    publishToGuest(app, c.guestId, "customer.pushReady", { customer: guestCustomer(app, c) });
  }
}

export function subscribePush(app: App, caller: GuestCaller, input: S["PushSubscriptionInput"]): S["GuestCards"] {
  const consent = input.consent;
  const customer = consent && app.store.customerOf(caller.guest.id, consent.businessId);
  if (consent && !customer) throw notFound("customer of this business");
  trackPushReady(app, caller.guest.id, () => {
    caller.device.push = structuredClone(input.subscription);
    if (customer && consent) customer.consent = { textVersion: consent.textVersion, at: app.clock.now() };
  });
  log.info("push subscription saved", { deviceId: caller.device.id, consent: consent !== undefined });
  return cards(app, caller.guest.id);
}

export function withdrawConsent(app: App, caller: GuestCaller, businessId: string): void {
  const customer = app.store.customerOf(caller.guest.id, businessId);
  if (!customer) throw notFound("customer of this business");
  trackPushReady(app, caller.guest.id, () => {
    delete customer.consent;
  });
  log.info("consent withdrawn", { customerId: customer.id });
}

export function guestCode(app: App, caller: GuestCaller): S["GuestCode"] {
  const token = issueToken(app, "guest-code", guestCodeTtlMs, { guestId: caller.guest.id });
  return { code: token.token, expiresAt: new Date(token.expiresAt).toISOString() };
}

/**
 * Register lookup by Guest code (creates the Customer like a first scan when the guest has none here)
 * or by the Pass code of a Wallet pass of this business. Every lookup is a visit: it records a scan.
 */
export function lookup(app: App, caller: StaffCaller, registerId: string, code: string): S["CustomerEntity"] {
  const register = registerFor(app, caller, registerId);
  const customer = lookupCustomer(app, caller, register, code);
  const now = app.clock.now();
  // A lookup has no device, so a later guest scan is never deduplicated into it (like the server).
  const scan = { id: newId("scn"), businessId: caller.business.id, registerId: register.id, customerId: customer.id, deviceId: "", marker: customer.marker, scannedAt: now, createdAt: now };
  app.store.scans.set(scan.id, scan);
  app.hub.publish(registerChannel(register.id), "scan.created", feedScan(app, scan));
  customer.lastSeenAt = now;
  log.debug("lookup scan recorded", { customerId: customer.id, registerId: register.id, scanId: scan.id });
  return staffCustomer(app, customer, caller.viewer);
}

function lookupCustomer(app: App, caller: StaffCaller, register: RegisterRec, code: string): CustomerRec {
  // A Pass code is matched regardless of case and surrounding spaces (it is typed by hand too).
  const passCode = code.trim().toLowerCase();
  if (passCode.length === passCodeLength) {
    log.debug("lookup by pass code", { registerId: register.id, normalized: passCode !== code });
    const customer = customerByPassCode(app, passCode, caller.business.id);
    if (!customer) throw notFound("pass code");
    log.info("customer found by pass code", { customerId: customer.id, registerId: register.id });
    return customer;
  }
  const token = peekToken(app, code, ["guest-code"]);
  const guest = token && app.store.guests.get(token.data["guestId"] ?? "");
  if (!guest) throw notFound("guest code");
  const existing = app.store.customerOf(guest.id, caller.business.id);
  if (existing) return existing;
  const customer = createCustomer(app, guest.id, caller.business, register);
  log.info("customer created by lookup", { customerId: customer.id, registerId: register.id });
  return customer;
}

export function patchClientAttrs(app: App, caller: GuestCaller, customerId: string, patch: unknown): Attrs {
  const customer = app.store.customers.get(customerId);
  if (!customer || customer.guestId !== caller.guest.id) throw notFound("customer");
  patchScope(app, customer.businessId, "customer", customer.attrs, "guest", "client", patch);
  return visibleAttrs(customer.attrs, "guest");
}

function dropCustomer(app: App, customer: CustomerRec): void {
  for (const r of app.store.redemptions.values()) {
    if (r.customerId !== customer.id || r.status !== "pending") continue;
    r.status = "cancelled";
    delete r.confirmToken;
  }
  // Scans stay, like Operations: reports keep them anonymous (docs/protocol.md, «Язык отчётов»).
  app.store.customers.delete(customer.id);
}

/** Deletes the guest and everything personal; Operations stay in the businesses' logs. */
export function deleteGuest(app: App, caller: GuestCaller): void {
  const guestId = caller.guest.id;
  const customers = app.store.customersOfGuest(guestId);
  const ids = new Set(customers.map((c) => c.id));
  forgetClaims(app, ids);
  forgetBagCodes(app, ids);
  forgetReferrals(app, ids);
  deleteFeedbackOf(app, ids);
  deleteResponsesOf(app, ids);
  deleteOffersOf(app, ids);
  forfeitPacksOf(app, ids);
  voidPassesOf(app, ids);
  for (const c of customers) dropCustomer(app, c);
  for (const d of app.store.devicesOfGuest(guestId)) app.store.devices.delete(d.token);
  app.store.guests.delete(guestId);
  log.info("guest deleted", { guestId, customers: customers.length });
}
