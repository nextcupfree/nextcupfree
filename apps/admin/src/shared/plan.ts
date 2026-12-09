// Plan features (`business.plan.features`): the UI marks locked actions before the server refuses them.
import type { Business } from "./types.ts";

/** Segments with conditions (filters) may be sent to. */
export const broadcastSegments = "broadcasts.segments";
/** Broadcasts may have a `scheduledAt`. */
export const broadcastScheduled = "broadcasts.scheduled";
/** The report builder, Saved reports and the paid breakdowns of Statistics. */
export const reportsBuilder = "reports.builder";
/** `POST /export`: report rows as a file. */
export const exportFeature = "export";
/** Images, logo, brand color and custom stamp images on the guest card; no service mark there. */
export const brandingFeature = "branding";

export function hasFeature(business: Pick<Business, "plan">, feature: string): boolean {
  return business.plan.features.includes(feature);
}
