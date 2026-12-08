// Plan features (`business.plan.features`): the UI marks locked actions before the server refuses them.
import type { Business } from "./types.ts";

/** Segments with conditions (filters) may be sent to. */
export const broadcastSegments = "broadcasts.segments";
/** Broadcasts may have a `scheduledAt`. */
export const broadcastScheduled = "broadcasts.scheduled";

export function hasFeature(business: Pick<Business, "plan">, feature: string): boolean {
  return business.plan.features.includes(feature);
}
