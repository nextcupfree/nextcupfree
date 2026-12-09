// Plan features (`business.plan.features`): the UI marks locked actions before the server refuses them.
import type { Business, Trial } from "./types.ts";

/** Sending and delivering Broadcasts at all (drafts and Segments can be saved on any plan). */
export const broadcastsFeature = "broadcasts";
/** Reminders are sent (their rules can be saved on any plan). */
export const remindersFeature = "reminders";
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

const dayMs = 24 * 60 * 60 * 1000;

/** Whole days left of an active Trial, a started day counted as a day; `undefined` outside an active Trial. */
export function trialDaysLeft(trial: Trial, now: number): number | undefined {
  if (trial.status !== "active" || trial.endsAt === undefined) return undefined;
  const left = Date.parse(trial.endsAt) - now;
  return left > 0 ? Math.ceil(left / dayMs) : undefined;
}
