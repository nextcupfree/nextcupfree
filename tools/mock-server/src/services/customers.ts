// Customers: creation on the first scan (with welcome Stamps), balances and event fan-out.
import type { App } from "../app.ts";
import { guestChannel, registerChannel } from "../events/hub.ts";
import { pickMarker } from "../models/marker.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { BusinessRec, CustomerRec, OperationRec, RegisterRec } from "../store/store.ts";
import { programsFor } from "./views.ts";

const log = logger("customers");
const feedWindowMs = 30 * 60 * 1000;

/** Markers in the register's feed of the last 30 minutes. */
function feedMarkers(app: App, registerId: string): Set<string> {
  const from = app.clock.now() - feedWindowMs;
  const out = new Set<string>();
  for (const s of app.store.scans.values()) if (s.registerId === registerId && s.scannedAt > from) out.add(s.marker);
  return out;
}

/**
 * Records an operation and updates the Customer's balance; returns the new balance.
 * `at` backdates it (an expiry happens at `expiresAt`, not when the server notices it).
 */
export function applyOperation(app: App, op: Omit<OperationRec, "id" | "createdAt">, at = app.clock.now()): { op: OperationRec; balance: number } {
  const rec: OperationRec = { ...op, id: newId("op"), createdAt: at };
  const customer = app.store.customers.get(op.customerId);
  if (!customer) throw new Error(`operation for unknown customer ${op.customerId}`);
  const perProgram = (customer.balances[op.programId] ??= {});
  const balance = (perProgram[op.counter] ?? 0) + op.amount;
  perProgram[op.counter] = balance;
  (customer.balanceChangedAt[op.programId] ??= {})[op.counter] = rec.createdAt;
  app.store.operations.set(rec.id, rec);
  log.info("operation", { id: rec.id, kind: rec.kind, customerId: rec.customerId, counter: rec.counter, amount: rec.amount, balance });
  return { op: rec, balance };
}

export function balanceOf(customer: CustomerRec, programId: string, counter: string): number {
  return customer.balances[programId]?.[counter] ?? 0;
}

/**
 * Creates the guest's Customer in a business at a register: a marker not in
 * the register's feed and welcome Stamps for every active program of the
 * register's location (ADR-0009).
 */
export function createCustomer(app: App, guestId: string, business: BusinessRec, register: RegisterRec): CustomerRec {
  const customer = newCustomer(app, guestId, business.id, feedMarkers(app, register.id));
  welcomeStamps(app, customer, business.id, register);
  return customer;
}

/**
 * A Customer created by a Partner offer (`joinPartner`, ADR-0015): no register, welcome Stamps in every
 * active program of the business by the rule of a first scan (ADR-0009).
 */
export function createPartnerCustomer(app: App, guestId: string, business: BusinessRec): CustomerRec {
  const customer = newCustomer(app, guestId, business.id, new Set());
  welcomeStamps(app, customer, business.id);
  return customer;
}

function welcomeStamps(app: App, customer: CustomerRec, businessId: string, register?: RegisterRec): void {
  for (const program of programsFor(app, businessId, register?.locationId)) {
    for (const [counter, config] of Object.entries(program.counters)) {
      const welcome = config.welcome ?? 0;
      if (welcome <= 0) continue;
      applyOperation(app, {
        businessId,
        customerId: customer.id,
        programId: program.id,
        counter,
        kind: "welcome",
        amount: welcome,
        ...(register ? { registerId: register.id } : {}),
      });
    }
  }
}

/** A Customer without welcome Stamps and without a register (a Card import claim). */
export function createClaimCustomer(app: App, guestId: string, businessId: string): CustomerRec {
  return newCustomer(app, guestId, businessId, new Set());
}

function newCustomer(app: App, guestId: string, businessId: string, takenMarkers: ReadonlySet<string>): CustomerRec {
  const now = app.clock.now();
  const customer: CustomerRec = {
    id: newId("cus"),
    businessId,
    guestId,
    marker: pickMarker(takenMarkers),
    attrs: {},
    balances: {},
    balanceChangedAt: {},
    createdAt: now,
    lastSeenAt: now,
  };
  app.store.customers.set(customer.id, customer);
  log.info("customer created", { id: customer.id, businessId });
  return customer;
}

/** Registers that should hear about a Customer: those with its scans in the last 30 minutes. */
export function recentRegisters(app: App, customerId: string): string[] {
  const from = app.clock.now() - feedWindowMs;
  const ids = new Set<string>();
  for (const s of app.store.scans.values()) if (s.customerId === customerId && s.scannedAt > from) ids.add(s.registerId);
  return [...ids];
}

export function publishToRegisters(app: App, registerIds: Iterable<string>, type: string, data: unknown): void {
  for (const id of new Set(registerIds)) app.hub.publish(registerChannel(id), type, data);
}

export function publishToGuest(app: App, guestId: string, type: string, data: unknown): void {
  app.hub.publish(guestChannel(guestId), type, data);
}
