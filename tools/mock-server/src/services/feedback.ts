// Feedback to the Owner (docs/protocol.md «Отзывы владельцу»). The text and the note are never logged.
import type { App } from "../app.ts";
import { lowRatingLink, lowRatingTexts } from "../models/email.ts";
import { feedbackNote, feedbackText, maxLowRating, orderedReasons } from "../models/feedback.ts";
import { Failure, notFound } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { FeedbackRec, OperationRec, S } from "../store/store.ts";
import type { GuestCaller } from "./access.ts";

const log = logger("feedback");
const dayMs = 86_400_000;
const alertWindowMs = 3_600_000;
const alertTickMs = 1000;

/** Staff member of the Customer's latest staff accrual in the last 24 hours (operations follow recovery merges). */
function latestCashier(app: App, customerId: string, now: number): string | undefined {
  let latest: OperationRec | undefined;
  for (const o of app.store.operations.values()) {
    if (o.customerId !== customerId || o.kind !== "accrual" || o.createdAt <= now - dayMs) continue;
    if (!latest || o.createdAt >= latest.createdAt) latest = o;
  }
  return latest?.staffId;
}

/** `createFeedback`: one per Customer in a rolling 24 hours, with the Location of the latest scan and the Cashier of the latest accrual. */
export function sendFeedback(app: App, caller: GuestCaller, customerId: string, input: S["FeedbackInput"]): S["FeedbackCreated"] {
  const customer = app.store.customers.get(customerId);
  if (!customer || customer.guestId !== caller.guest.id) throw notFound("customer");
  const reasons = orderedReasons(input.reasons);
  const text = feedbackText(input.text);
  const now = app.clock.now();
  const recent = [...app.store.feedback.values()].filter((f) => f.customerId === customer.id && f.createdAt > now - dayMs);
  if (recent.length > 0) {
    const last = Math.max(...recent.map((f) => f.createdAt));
    const retryAfterSeconds = Math.max(1, Math.ceil((last + dayMs - now) / 1000));
    log.warn("feedback over the limit", { customerId: customer.id });
    throw new Failure("LIMIT_EXCEEDED", "one feedback per day", { limit: "feedback", retryAfterSeconds });
  }
  let latest: { scannedAt: number; registerId: string } | undefined;
  for (const s of app.store.scans.values()) if (s.customerId === customer.id && (!latest || s.scannedAt >= latest.scannedAt)) latest = s;
  const locationId = latest && app.store.registers.get(latest.registerId)?.locationId;
  const staffId = latestCashier(app, customer.id, now);
  const rec: FeedbackRec = {
    id: newId("fbk"),
    businessId: customer.businessId,
    customerId: customer.id,
    rating: input.rating,
    reasons,
    ...(text !== undefined ? { text } : {}),
    ...(locationId !== undefined ? { locationId } : {}),
    ...(staffId !== undefined ? { staffId } : {}),
    ...(input.rating <= maxLowRating ? { alertPending: true } : {}),
    createdAt: now,
  };
  app.store.feedback.set(rec.id, rec);
  log.debug("feedback created", { businessId: rec.businessId, customerId: customer.id, rating: rec.rating, reasons: reasons.length, hasStaff: staffId !== undefined, textLength: text === undefined ? 0 : [...text].length });
  return { id: rec.id, createdAt: new Date(now).toISOString() };
}

export function feedbackOf(app: App, businessId: string): FeedbackRec[] {
  return [...app.store.feedback.values()].filter((f) => f.businessId === businessId);
}

/** `PATCH /entities/feedback/{id}`: `read` and `resolved` set their time once, `resolved` also reads it, `false` reopens. */
export function patchFeedback(app: App, id: string, patch: S["FeedbackPatch"]): void {
  const rec = app.store.feedback.get(id);
  if (!rec) return;
  const note = patch.note === undefined ? undefined : { value: feedbackNote(patch.note) };
  const now = app.clock.now();
  if (patch.read || patch.resolved) rec.readAt ??= now;
  if (patch.resolved) rec.resolvedAt ??= now;
  if (patch.resolved === false) delete rec.resolvedAt;
  if (note) {
    if (note.value === undefined) delete rec.note;
    else rec.note = note.value;
  }
  log.debug("feedback updated", { id, read: patch.read === true, resolved: patch.resolved ?? null, noteLength: note ? [...(note.value ?? "")].length : null });
}

/**
 * Emails about low ratings (docs/protocol.md «Письмо о низкой оценке»): one per business in a rolling
 * hour, to every Owner with an email who keeps `lowRatingEmails` on. Read Feedback is left out.
 */
export function dispatchLowRatings(app: App): void {
  const now = app.clock.now();
  const waiting = new Map<string, FeedbackRec[]>();
  for (const f of app.store.feedback.values()) if (f.alertPending) waiting.set(f.businessId, [...(waiting.get(f.businessId) ?? []), f]);
  for (const [businessId, all] of waiting) {
    const business = app.store.businesses.get(businessId);
    if (!business || (business.lowRatingMailAt !== undefined && business.lowRatingMailAt > now - alertWindowMs)) continue;
    for (const f of all) delete f.alertPending;
    const unread = all.filter((f) => f.readAt === undefined);
    const owners = [...app.store.staff.values()].filter((s) => s.businessId === businessId && s.role === "owner" && s.email !== undefined && s.lowRatingEmails !== false);
    const [first] = unread;
    if (!first || owners.length === 0) {
      log.debug("low rating email skipped", { businessId, reason: first ? "no recipients" : "read" });
      continue;
    }
    const location = first.locationId && app.store.locations.get(first.locationId)?.name;
    const low = unread.length === 1 ? { count: 1, rating: first.rating, reasons: first.reasons, ...(location ? { location } : {}) } : { count: unread.length };
    const link = lowRatingLink(app.config);
    for (const o of owners) app.store.emails.unshift({ to: o.email ?? "", kind: "low-rating", sentAt: now, locale: o.locale, ...lowRatingTexts(o.locale, low, link) });
    business.lowRatingMailAt = now;
    log.debug("low rating email", { businessId, count: unread.length, recipients: owners.length });
  }
}

export function startLowRatingEmails(app: App): () => void {
  log.info("low rating emails started", { intervalMs: alertTickMs });
  const timer = setInterval(() => dispatchLowRatings(app), alertTickMs);
  // A browser timer is a number without `unref`.
  timer.unref?.();
  return () => clearInterval(timer);
}

/** `DELETE /guest`: Feedback of these Customers is deleted (free text may hold personal data). */
export function deleteFeedbackOf(app: App, customerIds: ReadonlySet<string>): void {
  for (const [id, f] of app.store.feedback) if (customerIds.has(f.customerId)) app.store.feedback.delete(id);
}

/** A recovery merge: Feedback follows the winning Customer. */
export function moveFeedback(app: App, fromCustomerId: string, toCustomerId: string): void {
  for (const f of app.store.feedback.values()) if (f.customerId === fromCustomerId) f.customerId = toCustomerId;
}
