// Time zone of report buckets: the business's own, else the browser's.
import type { Location } from "../../shared/types.ts";

/** `timezone` of the first Location that has one, else the browser time zone. */
export function reportTimeZone(locations: readonly Pick<Location, "timezone">[]): string {
  return locations.find((l) => l.timezone)?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
}
