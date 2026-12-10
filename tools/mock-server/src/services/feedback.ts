// Feedback to the Owner (docs/protocol.md «Отзывы владельцу»). The text is never logged.
import type { App } from "../app.ts";
import { feedbackText } from "../models/feedback.ts";
import { Failure, notFound } from "../platform/errors.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { FeedbackRec, S } from "../store/store.ts";
import type { GuestCaller } from "./access.ts";

const log = logger("feedback");
const dayMs = 86_400_000;

/** `createFeedback`: one per Customer in a rolling 24 hours, with the Location of the latest scan. */
export function sendFeedback(app: App, caller: GuestCaller, customerId: string, input: S["FeedbackInput"]): S["FeedbackCreated"] {
  const customer = app.store.customers.get(customerId);
  if (!customer || customer.guestId !== caller.guest.id) throw notFound("customer");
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
  const rec: FeedbackRec = {
    id: newId("fbk"),
    businessId: customer.businessId,
    customerId: customer.id,
    rating: input.rating,
    ...(text !== undefined ? { text } : {}),
    ...(locationId !== undefined ? { locationId } : {}),
    createdAt: now,
  };
  app.store.feedback.set(rec.id, rec);
  log.debug("feedback created", { businessId: rec.businessId, customerId: customer.id, rating: rec.rating, textLength: text === undefined ? 0 : [...text].length });
  return { id: rec.id, createdAt: new Date(now).toISOString() };
}

export function feedbackOf(app: App, businessId: string): FeedbackRec[] {
  return [...app.store.feedback.values()].filter((f) => f.businessId === businessId);
}

/** `PATCH /entities/feedback/{id}` `{ read: true }`: sets `readAt` once. */
export function markRead(app: App, id: string): void {
  const rec = app.store.feedback.get(id);
  if (!rec || rec.readAt !== undefined) return;
  rec.readAt = app.clock.now();
  log.debug("feedback read", { id });
}

/** `DELETE /guest`: Feedback of these Customers is deleted (free text may hold personal data). */
export function deleteFeedbackOf(app: App, customerIds: ReadonlySet<string>): void {
  for (const [id, f] of app.store.feedback) if (customerIds.has(f.customerId)) app.store.feedback.delete(id);
}

/** A recovery merge: Feedback follows the winning Customer. */
export function moveFeedback(app: App, fromCustomerId: string, toCustomerId: string): void {
  for (const f of app.store.feedback.values()) if (f.customerId === fromCustomerId) f.customerId = toCustomerId;
}
