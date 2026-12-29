// Bag codes (docs/protocol.md, «Коды в пакет»): issue and cancel Code batches, use a code.
import { digest } from "#runtime";
import type { App } from "../app.ts";
import { bagCodesQuota, batchStatusOf, checkBagCodeLimits, codeBatchTtlMs, maxBatchCodes } from "../models/bag-code.ts";
import { effectivePlan, quotaOf } from "../models/plan.ts";
import { Failure, invalid, notFound, quotaExceeded } from "../platform/errors.ts";
import type { Reply } from "../platform/http.ts";
import { newCode, newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { BagCodeRec, CodeBatchRec, DeviceRec, OperationKind, S } from "../store/store.ts";
import type { StaffCaller } from "./access.ts";
import { applyOperation, balanceOf, createPartnerCustomer } from "./customers.ts";
import { expireBalanceIfDue } from "./expiry.ts";
import { newGuestDevice } from "./scan.ts";
import { cards, codeBatch } from "./views.ts";

const log = logger("bag-codes");

const codesOf = (app: App, batchId: string): BagCodeRec[] => app.store.bagCodes.get(batchId) ?? [];
const usedOf = (app: App, batchId: string) => codesOf(app, batchId).filter((c) => c.usedAt !== undefined).length;

export function codeBatchesOf(app: App, businessId: string): CodeBatchRec[] {
  return [...app.store.codeBatches.values()].filter((b) => b.businessId === businessId);
}

export function codeBatchView(app: App, rec: CodeBatchRec): S["CodeBatch"] {
  return codeBatch(rec, usedOf(app, rec.id), app.clock.now());
}

/** Gives every unused code of an active batch a new value (the earlier ones stop working); returns the links. */
function rotate(app: App, rec: CodeBatchRec): string[] {
  if (batchStatusOf(rec, app.clock.now()) !== "active") return [];
  return codesOf(app, rec.id)
    .filter((c) => c.usedAt === undefined)
    .map((c) => {
      const code = newCode(16);
      c.codeHash = digest(code);
      return `${app.config.guestAppUrl}/bag?code=${code}`;
    });
}

/** `codeBatch.create`: checks in protocol order, then all codes or none. Replays re-issue the unused codes. */
export function createCodeBatch(app: App, caller: StaffCaller, input: S["CodeBatchInput"]): Reply {
  const businessId = caller.business.id;
  const program = app.store.programs.get(input.programId);
  if (!program || program.businessId !== businessId || !program.active) throw invalid("programId", "programId must be an active program of the business");
  const counter = program.counters[input.counter];
  if (!counter || counter.earn) throw invalid("counter", "counter must be a counter of the program without cashback");
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > maxBatchCodes) throw invalid("count", `count must be 1-${maxBatchCodes}`);
  const now = app.clock.now();
  const quota = quotaOf(effectivePlan(caller.business, now), bagCodesQuota);
  const unused = codeBatchesOf(app, businessId)
    .filter((b) => batchStatusOf(b, now) === "active")
    .reduce((sum, b) => sum + b.issued - usedOf(app, b.id), 0);
  if (quota !== undefined && unused + input.count > quota) {
    log.debug("quota refused", { businessId, unused, count: input.count, quota });
    throw quotaExceeded(bagCodesQuota, quota);
  }

  const rec: CodeBatchRec = {
    id: newId("cbt"),
    businessId,
    programId: program.id,
    counter: input.counter,
    issued: input.count,
    expiresAt: now + codeBatchTtlMs,
    createdAt: now,
  };
  app.store.codeBatches.set(rec.id, rec);
  app.store.bagCodes.set(rec.id, Array.from({ length: input.count }, () => ({ batchId: rec.id, codeHash: "" })));
  log.info("code batch issued", { id: rec.id, businessId, count: input.count });
  const answer = (): Reply => ({ status: 200, body: { ...codeBatchView(app, rec), links: rotate(app, rec) }, replay: answer });
  return answer();
}

/** `codeBatch.cancel`: the unused codes stop working, the units already given stay. */
export function cancelCodeBatch(app: App, caller: StaffCaller, codeBatchId: string): S["CodeBatch"] {
  const rec = app.store.codeBatches.get(codeBatchId);
  if (!rec || rec.businessId !== caller.business.id) throw notFound("code batch");
  const status = batchStatusOf(rec, app.clock.now());
  if (status !== "active") throw invalid("status", `the code batch is ${status}`);
  rec.cancelledAt = app.clock.now();
  log.info("code batch cancelled", { id: rec.id });
  return codeBatchView(app, rec);
}

function refused(reason: "unknown" | "used" | "cancelled" | "expired" | "program"): Failure {
  log.debug("bag code refused", { reason });
  return invalid("code", `the bag code is ${reason}`, { reason });
}

/** Gives the guest 1 unit for a Bag code, creating guest and Customer if needed. A refusal changes nothing. */
export function takeBagCode(app: App, current: DeviceRec | undefined, code: string, secure: boolean): Reply {
  const hash = digest(code);
  const rec = [...app.store.bagCodes.values()].flat().find((c) => c.codeHash === hash);
  const batch = rec && app.store.codeBatches.get(rec.batchId);
  if (!rec || !batch) throw refused("unknown");
  const { businessId, programId, counter } = batch;
  if (rec.usedAt !== undefined) {
    const owner = rec.customerId === undefined ? undefined : app.store.customers.get(rec.customerId);
    if (!current || owner?.guestId !== current.guestId) throw refused("used");
    log.debug("bag code repeated", { codeBatchId: batch.id });
    return { status: 200, body: { businessId, ...cards(app, current.guestId) } };
  }
  const now = app.clock.now();
  const status = batchStatusOf(batch, now);
  if (status !== "active") throw refused(status);
  const program = app.store.programs.get(programId);
  const config = program?.counters[counter];
  const business = app.store.businesses.get(businessId);
  if (!program?.active || !config || !business) throw refused("program");

  const existing = current && app.store.customerOf(current.guestId, businessId);
  if (existing) {
    expireBalanceIfDue(app, existing, programId, counter);
    const history = (kind: OperationKind) =>
      [...app.store.operations.values()].filter((o) => o.kind === kind && o.customerId === existing.id && o.programId === programId && o.counter === counter);
    checkBagCodeLimits({
      config,
      rewards: program.rewards,
      counter,
      balance: balanceOf(existing, programId, counter),
      accruals: history("accrual"),
      codes: history("bagCode"),
      now,
    });
  }

  const cookies: string[] = [];
  let device = current;
  if (!device) {
    const created = newGuestDevice(app, secure);
    device = created.device;
    cookies.push(created.cookie);
  }
  const customer = existing ?? createPartnerCustomer(app, device.guestId, business);
  applyOperation(app, { businessId, customerId: customer.id, programId, counter, kind: "bagCode", amount: 1 });
  customer.lastSeenAt = now;
  rec.usedAt = now;
  rec.customerId = customer.id;
  log.debug("bag code used", { codeBatchId: batch.id, customerId: customer.id, created: existing === undefined });
  return { status: 200, body: { businessId, ...cards(app, device.guestId) }, cookies };
}

/** `DELETE /guest`: the used codes of these Customers stay used and forget the Customer. */
export function forgetBagCodes(app: App, customerIds: ReadonlySet<string>): void {
  for (const rec of [...app.store.bagCodes.values()].flat()) {
    if (rec.customerId !== undefined && customerIds.has(rec.customerId)) delete rec.customerId;
  }
}

/** A recovery merge: used codes follow the winning Customer. */
export function moveBagCodes(app: App, fromCustomerId: string, toCustomerId: string): void {
  for (const rec of [...app.store.bagCodes.values()].flat()) if (rec.customerId === fromCustomerId) rec.customerId = toCustomerId;
}
