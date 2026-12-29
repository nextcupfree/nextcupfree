// Prepaid packs (docs/protocol.md «Абонементы», ADR-0023): Pack types, sale, write-off after a Scan, undo,
// refund and the insert-only log of entries. No tap of the guest: the units are already paid.
import type { App } from "../app.ts";
import { maxActivePacks, maxActiveTypes, maxGuestEntries, packTypeFields, packUsedTexts, scanWindowMs, suggestedRefund, undoWindowMs } from "../models/pack.ts";
import { Failure, invalid, notFound } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import { recordNotification } from "../push/outbox.ts";
import type { CustomerRec, PackEntryRec, PackRec, PackTypeRec, S } from "../store/store.ts";
import { customerFor, type GuestCaller, registerFor, type StaffCaller } from "./access.ts";
import { publishToGuest, publishToRegisters } from "./customers.ts";
import { businessLocale } from "./locales.ts";
import { guestCustomer, hasPushSubscription, staffCustomer } from "./views.ts";

const log = logger("packs");
const iso = (ms: number) => new Date(ms).toISOString();
const rubles = (amount: number): S["Price"] => ({ amount, currency: "RUB" });

export function packTypeView(t: PackTypeRec): S["PackType"] {
  return { id: t.id, title: t.title, units: t.units, price: rubles(t.price), active: t.active, createdAt: iso(t.createdAt) };
}

/** The Owner's view of a sold pack. */
export function packView(p: PackRec): S["PrepaidPack"] {
  return {
    id: p.id,
    packTypeId: p.packTypeId,
    customerId: p.customerId,
    title: p.title,
    units: p.units,
    left: p.left,
    price: rubles(p.price),
    status: p.status,
    ...(p.status === "active" ? { suggestedRefund: suggestedRefund(p) } : {}),
    ...(p.refundAmount !== undefined ? { refundAmount: p.refundAmount } : {}),
    staffId: p.staffId,
    registerId: p.registerId,
    createdAt: iso(p.createdAt),
    ...(p.closedAt !== undefined ? { closedAt: iso(p.closedAt) } : {}),
  };
}

function entryView(e: PackEntryRec): S["PackEntry"] {
  const { businessId: _businessId, createdAt, ...rest } = e;
  return { ...rest, createdAt: iso(createdAt) };
}

function guestEntryView(e: PackEntryRec, title: string): S["GuestPackEntry"] {
  return { id: e.id, packId: e.packId, title, kind: e.kind, units: e.units, createdAt: iso(e.createdAt) };
}

function checkActiveTypes(app: App, businessId: string, except?: string): void {
  const active = [...app.store.packTypes.values()].filter((t) => t.businessId === businessId && t.active && t.id !== except).length;
  if (active >= maxActiveTypes) throw invalid("active", `at most ${maxActiveTypes} pack types can be active`, { reason: "tooMany" });
}

export function createPackType(app: App, caller: StaffCaller, input: S["PackTypeInput"]): PackTypeRec {
  const { title = "", units = 0, price = 0 } = packTypeFields(input);
  const active = input.active !== false;
  if (active) checkActiveTypes(app, caller.business.id);
  const rec: PackTypeRec = { id: newId("pkt"), businessId: caller.business.id, title, units, price, active, createdAt: app.clock.now() };
  app.store.packTypes.set(rec.id, rec);
  log.info("pack type created", { id: rec.id, units, active });
  return rec;
}

export function updatePackType(app: App, id: string, patch: S["PackTypePatch"]): void {
  const rec = app.store.packTypes.get(id);
  if (!rec) return;
  const fields = packTypeFields(patch);
  if (patch.active === true) checkActiveTypes(app, rec.businessId, rec.id);
  Object.assign(rec, fields, patch.active === undefined ? {} : { active: patch.active });
  log.debug("pack type updated", { id, fields: Object.keys(patch) });
}

const entriesOf = (app: App, packId: string) => [...app.store.packEntries.values()].filter((e) => e.packId === packId);

/** The latest sale or write-off that is not undone. */
function lastEntry(app: App, packId: string): PackEntryRec | undefined {
  const entries = entriesOf(app, packId);
  const undone = new Set(entries.map((e) => e.undoes));
  return entries.findLast((e) => (e.kind === "sale" || e.kind === "use") && !undone.has(e.id));
}

/** What `pack.undo` would undo now. */
function undoable(app: App, packId: string): S["PackUndoable"] | undefined {
  const e = lastEntry(app, packId);
  if (!e || app.clock.now() - e.createdAt >= undoWindowMs) return undefined;
  return { entryId: e.id, kind: e.kind === "sale" ? "sale" : "use", units: Math.abs(e.units), until: iso(e.createdAt + undoWindowMs) };
}

/** `Customer.packs`: active ones and a used one while its last write-off can be undone, oldest first; absent without any. */
export function customerPacks(app: App, c: CustomerRec): { packs?: S["CustomerPack"][] } {
  const packs: S["CustomerPack"][] = [];
  for (const p of app.store.packs.values()) {
    if (p.customerId !== c.id || (p.status !== "active" && p.status !== "used")) continue;
    const undo = undoable(app, p.id);
    if (p.status === "used" && !undo) continue;
    packs.push({
      id: p.id, title: p.title, units: p.units, left: p.left, price: rubles(p.price), status: p.status, createdAt: iso(p.createdAt),
      ...(undo ? { undo } : {}),
    });
  }
  return packs.length ? { packs } : {};
}

function append(app: App, p: PackRec, e: Omit<PackEntryRec, "id" | "businessId" | "packId" | "createdAt">): PackEntryRec {
  const rec: PackEntryRec = { ...e, id: newId("pen"), businessId: p.businessId, packId: p.id, createdAt: app.clock.now() };
  app.store.packEntries.set(rec.id, rec);
  p.left += rec.units;
  log.info("pack entry", { id: rec.id, packId: p.id, kind: rec.kind, units: rec.units, left: p.left });
  return rec;
}

function close(app: App, p: PackRec, status: PackRec["status"]): void {
  p.status = status;
  p.closedAt = app.clock.now();
}

/** Emits `pack.changed` to the Register of the entry, if any, and to the guest; returns the command's answer. */
function changed(app: App, p: PackRec, e: PackEntryRec): S["PackResult"] {
  const customer = app.store.customers.get(p.customerId);
  if (customer) {
    const data = { pack: { id: p.id, title: p.title, units: p.units, left: p.left, status: p.status }, entry: guestEntryView(e, p.title) };
    if (e.registerId) publishToRegisters(app, [e.registerId], "pack.changed", { customer: staffCustomer(app, customer), ...data });
    publishToGuest(app, customer.guestId, "pack.changed", { customer: guestCustomer(app, customer), ...data });
  }
  return { pack: packView(p), entry: entryView(e) };
}

export function sellPack(app: App, caller: StaffCaller, input: S["PackSellInput"]): S["PackResult"] {
  const businessId = caller.business.id;
  const customer = customerFor(app, businessId, input.customerId);
  const register = registerFor(app, caller, input.registerId);
  const type = app.store.packTypes.get(input.packTypeId);
  if (!type || type.businessId !== businessId) throw notFound("pack type");
  if (!type.active) throw invalid("packTypeId", "the pack type is turned off", { reason: "inactive" });
  if (input.units !== type.units || input.price.amount !== type.price) throw invalid("price", "the terms of the pack type have changed", { reason: "changed" });
  const active = [...app.store.packs.values()].filter((p) => p.customerId === customer.id && p.status === "active").length;
  if (active >= maxActivePacks) throw invalid("customerId", `a customer has at most ${maxActivePacks} active packs`, { reason: "tooMany" });
  const pack: PackRec = {
    id: newId("ppk"), businessId, packTypeId: type.id, customerId: customer.id, title: type.title, units: type.units, left: 0, price: type.price,
    status: "active", staffId: caller.staff.id, registerId: register.id, createdAt: app.clock.now(),
  };
  app.store.packs.set(pack.id, pack);
  return changed(app, pack, append(app, pack, { kind: "sale", units: pack.units, amount: pack.price, staffId: caller.staff.id, registerId: register.id }));
}

function packFor(app: App, caller: StaffCaller, packId: string): PackRec {
  const pack = app.store.packs.get(packId);
  if (!pack || pack.businessId !== caller.business.id) throw notFound("pack");
  return pack;
}

const closed = () => invalid("packId", "the pack is closed", { reason: "closed" });

export function usePack(app: App, caller: StaffCaller, input: S["PackUseInput"]): S["PackResult"] {
  const pack = packFor(app, caller, input.packId);
  const register = registerFor(app, caller, input.registerId);
  if (input.units < 1) throw invalid("units", "units must be at least 1");
  if (pack.status !== "active") throw closed();
  if (input.units > pack.left) throw new Failure("INSUFFICIENT_BALANCE", "not enough units left", { balance: pack.left, cost: input.units });
  const since = app.clock.now() - scanWindowMs;
  const scanned = [...app.store.scans.values()].some((s) => s.customerId === pack.customerId && s.registerId === register.id && s.scannedAt > since);
  if (!scanned) throw invalid("packId", "the guest has not scanned this register recently", { reason: "noScan" });
  const entry = append(app, pack, { kind: "use", units: -input.units, amount: 0, staffId: caller.staff.id, registerId: register.id });
  if (pack.left === 0) close(app, pack, "used");
  notifyUsed(app, caller, pack, input.units);
  return changed(app, pack, entry);
}

/** The Service notification `pack.used`: no consent needed, only a Push subscription. */
function notifyUsed(app: App, caller: StaffCaller, pack: PackRec, units: number): void {
  const customer = app.store.customers.get(pack.customerId);
  if (!customer || !hasPushSubscription(app, customer)) {
    log.debug("pack.used left out: no push subscription", { packId: pack.id });
    return;
  }
  const { business } = caller;
  const { title, body } = packUsedTexts(businessLocale(app, business.id, "pack.used"), business.name, pack, units);
  recordNotification(app, customer.id, { kind: "pack.used", title, body, url: `/cards/${encodeURIComponent(business.id)}`, businessId: business.id }, { businessId: business.id });
}

export function undoPackEntry(app: App, caller: StaffCaller, entryId: string): S["PackResult"] {
  const entry = app.store.packEntries.get(entryId);
  const pack = entry && app.store.packs.get(entry.packId);
  if (!entry || !pack || entry.businessId !== caller.business.id) throw notFound("pack entry");
  if (entry.registerId) registerFor(app, caller, entry.registerId);
  const open = (pack.status === "active" || pack.status === "used") && app.store.customers.has(pack.customerId);
  if (!open || lastEntry(app, pack.id)?.id !== entry.id) throw invalid("entryId", "only the last sale or write-off can be undone", { reason: "notLast" });
  if (app.clock.now() - entry.createdAt >= undoWindowMs) throw invalid("entryId", "the entry is too old to undo", { reason: "tooLate" });
  const undo = append(app, pack, {
    kind: "undo", units: -entry.units, amount: 0 - entry.amount, staffId: caller.staff.id, undoes: entry.id,
    ...(entry.registerId ? { registerId: entry.registerId } : {}),
  });
  if (entry.kind === "sale") close(app, pack, "cancelled");
  else {
    pack.status = "active";
    delete pack.closedAt;
  }
  return changed(app, pack, undo);
}

/** Owner only (checked by the route). */
export function refundPack(app: App, caller: StaffCaller, input: S["PackRefundInput"]): S["PackResult"] {
  const pack = packFor(app, caller, input.packId);
  if (pack.status !== "active") throw closed();
  if (input.amount < 0 || input.amount > pack.price) throw invalid("amount", "amount must be from 0 to the price of the pack");
  const entry = append(app, pack, { kind: "refund", units: -pack.left, amount: 0 - input.amount, staffId: caller.staff.id });
  pack.refundAmount = input.amount;
  close(app, pack, "refunded");
  return changed(app, pack, entry);
}

/** The guest's history of one card: the latest entries, newest first. */
export function guestPackEntries(app: App, caller: GuestCaller, customerId: string): S["GuestPackEntries"] {
  const customer = app.store.customers.get(customerId);
  if (!customer || customer.guestId !== caller.guest.id) throw notFound("customer");
  const entries = [...app.store.packEntries.values()].flatMap((e) => {
    const pack = app.store.packs.get(e.packId);
    return pack?.customerId === customer.id ? [guestEntryView(e, pack.title)] : [];
  });
  return { entries: entries.reverse().slice(0, maxGuestEntries) };
}

/** Rows of the report dataset `packEntries`. */
export function packEntryRows(app: App, businessId: string): (Omit<S["PackEntry"], "undoes"> & { packTypeId: string; customerId: string })[] {
  return [...app.store.packEntries.values()].flatMap((e) => {
    const pack = app.store.packs.get(e.packId);
    if (!pack || e.businessId !== businessId) return [];
    const { undoes: _undoes, ...row } = entryView(e);
    return [{ ...row, packTypeId: pack.packTypeId, customerId: pack.customerId }];
  });
}

/** A recovery merge: packs follow the surviving Customer. */
export function movePacks(app: App, fromCustomerId: string, toCustomerId: string): void {
  for (const p of app.store.packs.values()) if (p.customerId === fromCustomerId) p.customerId = toCustomerId;
}

/** `DELETE /guest`: units left in active packs are lost; the sales stay in the business. */
export function forfeitPacksOf(app: App, customerIds: ReadonlySet<string>): void {
  for (const p of app.store.packs.values()) {
    if (!customerIds.has(p.customerId) || p.status !== "active") continue;
    append(app, p, { kind: "forfeit", units: -p.left, amount: 0 });
    close(app, p, "forfeited");
  }
}
