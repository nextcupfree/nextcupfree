// Broadcast rules that do not depend on state: quiet hours, time zones, segment fields
// (docs/protocol.md, «Рассылки»).

/** Time zone of a Customer without a Scan at a Location with a time zone. */
export const defaultTimeZone = "Europe/Moscow";

/** Quiet hours: from 22:00 to 09:00 local time. */
const quietFrom = 22 * 3600;
const quietUntil = 9 * 3600;
const daySeconds = 24 * 3600;

export const yearMs = 365 * 86400_000;
export const weekMs = 7 * 86400_000;

/** Seconds since local midnight at `ms` in a time zone. */
function localSeconds(ms: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(ms);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part("hour") * 3600 + part("minute") * 60 + part("second");
}

/** When a Broadcast due at `ms` may be delivered: inside quiet hours it moves to the next 09:00 local time. */
export function deliveryTime(ms: number, timeZone: string): number {
  const local = localSeconds(ms, timeZone);
  if (local >= quietUntil && local < quietFrom) return ms;
  const wait = local >= quietFrom ? daySeconds - local + quietUntil : quietUntil - local;
  return ms - (ms % 1000) + wait * 1000;
}

/** Whether a name is an IANA time zone known to the runtime. */
export function isTimeZone(name: string): boolean {
  if (name === "") return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

const customerFields = new Set(["id", "marker", "pushReady", "marketingConsent", "lastSeenAt", "createdAt"]);
const attrsField = /^attrs\.(client|staff|owner|public)\.[^.]+(\.[^.]+)*$/;

/** Fields a Segment may filter on: the fields of the customer list. */
export function isSegmentField(field: string): boolean {
  return customerFields.has(field) || attrsField.test(field);
}
