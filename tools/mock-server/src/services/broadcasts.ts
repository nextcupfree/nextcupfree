// Broadcasts (docs/protocol.md, «Рассылки»): `broadcast.send` selects Push-ready Customers of a
// Segment within quotas; each recipient is dispatched at its due time (quiet hours, `scheduledAt`)
// after a second check of the consent.
import type { App } from "../app.ts";
import { defaultTimeZone, deliveryTime, weekMs, yearMs } from "../models/broadcast.ts";
import { hasFeature, quotaOf } from "../models/plan.ts";
import { featureNotInPlan, invalid, notFound, quotaExceeded } from "../platform/errors.ts";
import { logger } from "../platform/log.ts";
import { recordNotification } from "../push/outbox.ts";
import type { BroadcastRec, BroadcastRecipientRec, CustomerRec, S } from "../store/store.ts";
import type { StaffCaller } from "./access.ts";
import { applyFilters } from "./filter.ts";
import { broadcast as view, isPushReady, staffCustomer } from "./views.ts";

const log = logger("broadcasts");
const dispatchMs = 1000;

export const featureSegments = "broadcasts.segments";
export const featureScheduled = "broadcasts.scheduled";
const quotaYear = "broadcasts.perCustomerPerYear";
const quotaWeek = "broadcasts.perCustomerPerWeek";

const recipientKey = (broadcastId: string, customerId: string) => `${broadcastId}:${customerId}`;

/** Time zone of the Location of the Customer's latest Scan; Europe/Moscow without one. */
export function timeZoneOf(app: App, customerId: string): string {
  let latest: { registerId: string; scannedAt: number } | undefined;
  for (const s of app.store.scans.values()) {
    if (s.customerId === customerId && (!latest || s.scannedAt >= latest.scannedAt)) latest = s;
  }
  const register = latest ? app.store.registers.get(latest.registerId) : undefined;
  const location = register ? app.store.locations.get(register.locationId) : undefined;
  return location?.timezone ?? defaultTimeZone;
}

/** Recipients of non-cancelled broadcasts a Customer got since `since`. */
function countSince(app: App, customerId: string, since: number): number {
  let n = 0;
  for (const r of app.store.broadcastRecipients.values()) {
    if (r.customerId === customerId && r.state !== "cancelled" && r.queuedAt > since) n++;
  }
  return n;
}

/** The first quota a Customer has used up, if any. */
function exhaustedQuota(app: App, plan: S["Plan"], customerId: string, now: number): { quota: string; limit: number } | undefined {
  for (const [quota, windowMs] of [
    [quotaYear, yearMs],
    [quotaWeek, weekMs],
  ] as const) {
    const limit = quotaOf(plan, quota);
    if (limit !== undefined && countSince(app, customerId, now - windowMs) >= limit) return { quota, limit };
  }
  return undefined;
}

/** Push-ready Customers of the business that match the Segment's filters. */
function candidates(app: App, caller: StaffCaller, filters: S["QueryFilter"][]): CustomerRec[] {
  const all = [...app.store.customers.values()].filter((c) => c.businessId === caller.business.id);
  const matched = new Set(applyFilters(app, all.map((c) => staffCustomer(app, c, "owner")), filters).map((c) => c.id));
  return all.filter((c) => matched.has(c.id) && isPushReady(app, c));
}

export function send(app: App, caller: StaffCaller, broadcastId: string): S["BroadcastResult"] {
  const b = app.store.broadcasts.get(broadcastId);
  if (!b || b.businessId !== caller.business.id) throw notFound("broadcast");
  if (b.status !== "draft") throw invalid("status", "only a draft broadcast can be sent");
  const segment = app.store.segments.get(b.segmentId);
  if (!segment) throw notFound("segment");
  const filters = segment.query.filters ?? [];
  const plan = caller.business.plan;
  if (filters.length > 0 && !hasFeature(plan, featureSegments)) throw featureNotInPlan(featureSegments);
  if (b.scheduledAt !== undefined && !hasFeature(plan, featureScheduled)) throw featureNotInPlan(featureScheduled);
  const now = app.clock.now();
  const start = b.scheduledAt === undefined ? now : Date.parse(b.scheduledAt);
  if (start < now) throw invalid("scheduledAt", "scheduledAt is in the past");

  const ready = candidates(app, caller, filters);
  log.debug("candidates", { broadcastId, filters: filters.length, pushReady: ready.length });
  if (ready.length === 0) throw invalid("segmentId", "the segment has no Push-ready Customers");
  let firstExhausted: { quota: string; limit: number } | undefined;
  const chosen: CustomerRec[] = [];
  for (const c of ready) {
    const exhausted = exhaustedQuota(app, plan, c.id, now);
    if (exhausted) firstExhausted ??= exhausted;
    else chosen.push(c);
  }
  if (chosen.length === 0 && firstExhausted) {
    log.warn("quota exceeded", { broadcastId, ...firstExhausted });
    throw quotaExceeded(firstExhausted.quota, firstExhausted.limit);
  }
  for (const c of chosen) {
    const rec: BroadcastRecipientRec = {
      businessId: b.businessId,
      broadcastId: b.id,
      customerId: c.id,
      queuedAt: now,
      dueAt: deliveryTime(start, timeZoneOf(app, c.id)),
      state: "pending",
    };
    app.store.broadcastRecipients.set(recipientKey(b.id, c.id), rec);
  }
  b.status = "queued";
  b.queuedAt = now;
  b.recipients = chosen.length;
  b.delivered = 0;
  log.info("broadcast queued", { broadcastId, recipients: chosen.length, skipped: ready.length - chosen.length });
  return { broadcast: view(b, caller.viewer) };
}

/** Cancels the pending recipients of a cancelled broadcast (they stop counting against quotas). */
export function cancelRecipients(app: App, broadcastId: string): void {
  let n = 0;
  for (const r of app.store.broadcastRecipients.values()) {
    if (r.broadcastId === broadcastId && r.state === "pending") {
      r.state = "cancelled";
      n++;
    }
  }
  log.debug("recipients cancelled", { broadcastId, recipients: n });
}

function dispatch(app: App, b: BroadcastRec | undefined, r: BroadcastRecipientRec): void {
  if (!b || b.status === "cancelled") {
    r.state = "cancelled";
    return;
  }
  const customer = app.store.customers.get(r.customerId);
  if (!customer || !isPushReady(app, customer)) {
    r.state = "skipped";
    log.debug("recipient skipped", { broadcastId: b.id, reason: customer ? "not push-ready" : "customer gone" });
    return;
  }
  recordNotification(app, customer.id, {
    kind: "broadcast",
    title: b.title,
    body: b.body,
    businessId: b.businessId,
    ...(b.url !== undefined ? { url: b.url } : {}),
    ...(b.imageUrl !== undefined ? { imageUrl: b.imageUrl } : {}),
  }, { businessId: b.businessId, broadcastId: b.id });
  r.state = "dispatched";
  b.delivered = (b.delivered ?? 0) + 1;
}

/** Dispatches every recipient that is due; called by the timer and before `/_test/notifications`. */
export function dispatchDue(app: App): void {
  const now = app.clock.now();
  const touched = new Set<string>();
  for (const r of app.store.broadcastRecipients.values()) {
    if (r.state !== "pending" || r.dueAt > now) continue;
    dispatch(app, app.store.broadcasts.get(r.broadcastId), r);
    touched.add(r.broadcastId);
  }
  for (const id of touched) {
    const b = app.store.broadcasts.get(id);
    if (!b || b.status === "cancelled") continue;
    const pending = [...app.store.broadcastRecipients.values()].some((r) => r.broadcastId === id && r.state === "pending");
    const status = pending ? "sending" : "sent";
    if (b.status !== status) log.info("broadcast status", { broadcastId: id, from: b.status, to: status, delivered: b.delivered });
    b.status = status;
  }
}

export function startDispatcher(app: App): () => void {
  log.info("dispatcher started", { intervalMs: dispatchMs });
  const timer = setInterval(() => dispatchDue(app), dispatchMs);
  timer.unref();
  return () => clearInterval(timer);
}
