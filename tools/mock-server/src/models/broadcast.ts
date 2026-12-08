// Broadcast rules that do not depend on state: quiet hours, time zones, segment fields
// (docs/protocol.md, «Рассылки»).
import { localSeconds } from "./zoned-time.ts";

/** Time zone of a Customer without a Scan at a Location with a time zone. */
export const defaultTimeZone = "Europe/Moscow";

/** Quiet hours: from 22:00 to 09:00 local time. */
const quietFrom = 22 * 3600;
const quietUntil = 9 * 3600;
const daySeconds = 24 * 3600;

export const yearMs = 365 * 86400_000;
export const weekMs = 7 * 86400_000;

/** When a Broadcast due at `ms` may be delivered: inside quiet hours it moves to the next 09:00 local time. */
export function deliveryTime(ms: number, timeZone: string): number {
  const local = localSeconds(ms, timeZone);
  if (local >= quietUntil && local < quietFrom) return ms;
  const wait = local >= quietFrom ? daySeconds - local + quietUntil : quietUntil - local;
  return ms - (ms % 1000) + wait * 1000;
}

const customerFields = new Set(["id", "marker", "pushReady", "marketingConsent", "lastSeenAt", "createdAt"]);
const attrsField = /^attrs\.(client|staff|owner|public)\.[^.]+(\.[^.]+)*$/;

/** Fields a Segment may filter on: the fields of the customer list. */
export function isSegmentField(field: string): boolean {
  return customerFields.has(field) || attrsField.test(field);
}
