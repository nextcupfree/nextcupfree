// Card imports (docs/protocol.md, «Перенос карт»): create rows with Claim links, new links, claims.
import { createHash } from "node:crypto";
import type { App } from "../app.ts";
import { amountLimit, cardImportsQuota, cardImportTtlMs, checkRows, labelOf, statusOf } from "../models/card-import.ts";
import { effectivePlan, quotaOf } from "../models/plan.ts";
import { Failure, invalid, notFound, quotaExceeded } from "../platform/errors.ts";
import type { Reply } from "../platform/http.ts";
import { newId, newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { CardImportRec, DeviceRec, S } from "../store/store.ts";
import type { StaffCaller } from "./access.ts";
import { applyOperation, createClaimCustomer } from "./customers.ts";
import { expireBalanceIfDue } from "./expiry.ts";
import { newGuestDevice } from "./scan.ts";
import { cardImport, cards } from "./views.ts";

const log = logger("card-imports");

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

/** Gives the Card import a new token (the earlier one stops working) and returns its Claim link. */
function rotate(app: App, rec: CardImportRec): string {
  const token = newToken(32);
  rec.tokenHash = hashOf(token);
  return `${app.config.guestAppUrl}/claim?token=${token}`;
}

/** The view with a fresh Claim link when the Card import still waits, otherwise without one. */
function linkView(app: App, rec: CardImportRec): S["CardImportLink"] {
  const now = app.clock.now();
  const view = cardImport(rec, now);
  return statusOf(rec, now) === "waiting" ? { ...view, claimUrl: rotate(app, rec) } : view;
}

export function cardImportsOf(app: App, businessId: string): CardImportRec[] {
  return [...app.store.cardImports.values()].filter((c) => c.businessId === businessId);
}

/** `cardImport.create`: checks in protocol order, then all rows or none. Replays re-issue the tokens. */
export function createCardImports(app: App, caller: StaffCaller, input: S["CardImportInput"]): Reply {
  const businessId = caller.business.id;
  const program = app.store.programs.get(input.programId);
  if (!program || program.businessId !== businessId || !program.active) throw invalid("programId", "programId must be an active program of the business");
  if (!program.counters[input.counter]) throw invalid("counter", `program has no counter ${input.counter}`);
  const limit = amountLimit(program, input.counter);
  const problem = checkRows(input.rows, limit);
  if (problem) {
    log.debug("rows refused", { businessId, field: problem.field });
    throw new Failure("VALIDATION_FAILED", `${problem.field} is invalid`, { ...problem });
  }
  const now = app.clock.now();
  const quota = quotaOf(effectivePlan(caller.business, now), cardImportsQuota);
  const waiting = cardImportsOf(app, businessId).filter((c) => statusOf(c, now) === "waiting").length;
  if (quota !== undefined && waiting + input.rows.length > quota) {
    log.debug("quota refused", { businessId, waiting, rows: input.rows.length, quota });
    throw quotaExceeded(cardImportsQuota, quota);
  }

  const recs = input.rows.map((row): CardImportRec => {
    const label = labelOf(row.label);
    const rec: CardImportRec = {
      id: newId("cim"),
      businessId,
      programId: program.id,
      counter: input.counter,
      amount: row.amount,
      ...(label !== undefined ? { label } : {}),
      tokenHash: "",
      expiresAt: now + cardImportTtlMs,
      createdBy: caller.staff.id,
      createdAt: now,
    };
    app.store.cardImports.set(rec.id, rec);
    return rec;
  });
  log.info("card imports created", { businessId, count: recs.length });
  const ids = recs.map((r) => r.id);
  const answer = (): Reply => ({
    status: 200,
    body: {
      cardImports: ids.flatMap((id) => {
        const rec = app.store.cardImports.get(id);
        return rec ? [linkView(app, rec)] : [];
      }),
    },
    replay: answer,
  });
  return answer();
}

/** `cardImport.link`: a new 90-day Claim link; a replay keeps `expiresAt` and re-issues the token. */
export function linkCardImport(app: App, caller: StaffCaller, cardImportId: string): Reply {
  const rec = app.store.cardImports.get(cardImportId);
  if (!rec || rec.businessId !== caller.business.id) throw notFound("card import");
  if (rec.claimedAt !== undefined) throw invalid("status", "the card import is already claimed");
  rec.expiresAt = app.clock.now() + cardImportTtlMs;
  log.debug("card import relinked", { id: rec.id });
  const answer = (): Reply => ({ status: 200, body: linkView(app, rec), replay: answer });
  return answer();
}

export function deleteCardImport(app: App, id: string): void {
  app.store.cardImports.delete(id);
}

const refused = (reason: "unknown" | "expired" | "used" | "program") =>
  new Failure("VALIDATION_FAILED", `the claim link is ${reason}`, { field: "token", reason });

/** Takes a Card import by its Claim link: adds the Stamps to the guest's Customer, creating guest and Customer if needed. */
export function claimCardImport(app: App, current: DeviceRec | undefined, token: string, secure: boolean): Reply {
  const hash = hashOf(token);
  const rec = [...app.store.cardImports.values()].find((c) => c.tokenHash === hash);
  if (!rec) throw refused("unknown");
  const now = app.clock.now();
  if (rec.claimedAt !== undefined) {
    const owner = rec.customerId === undefined ? undefined : app.store.customers.get(rec.customerId);
    if (current && owner?.guestId === current.guestId) {
      log.debug("claim repeated", { id: rec.id });
      return { status: 200, body: { businessId: rec.businessId, ...cards(app, current.guestId) } };
    }
    throw refused("used");
  }
  if (now >= rec.expiresAt) throw refused("expired");
  const program = app.store.programs.get(rec.programId);
  if (!program?.active) throw refused("program");

  const cookies: string[] = [];
  let device = current;
  if (!device) {
    const created = newGuestDevice(app, secure);
    device = created.device;
    cookies.push(created.cookie);
  }
  const existing = app.store.customerOf(device.guestId, rec.businessId);
  const customer = existing ?? createClaimCustomer(app, device.guestId, rec.businessId);
  expireBalanceIfDue(app, customer, rec.programId, rec.counter);
  applyOperation(app, { businessId: rec.businessId, customerId: customer.id, programId: rec.programId, counter: rec.counter, kind: "import", amount: rec.amount, staffId: rec.createdBy });
  rec.claimedAt = now;
  rec.customerId = customer.id;
  log.debug("card import claimed", { id: rec.id, customerId: customer.id, created: existing === undefined });
  return { status: 200, body: { businessId: rec.businessId, ...cards(app, device.guestId) }, cookies };
}

/** `DELETE /guest`: claimed Card imports of these Customers forget the label and the Customer. */
export function forgetClaims(app: App, customerIds: ReadonlySet<string>): void {
  for (const rec of app.store.cardImports.values()) {
    if (rec.customerId === undefined || !customerIds.has(rec.customerId)) continue;
    delete rec.label;
    delete rec.customerId;
  }
}

/** A recovery merge: claimed Card imports follow the winning Customer. */
export function moveClaims(app: App, fromCustomerId: string, toCustomerId: string): void {
  for (const rec of app.store.cardImports.values()) if (rec.customerId === fromCustomerId) rec.customerId = toCustomerId;
}
