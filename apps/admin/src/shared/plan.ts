// Plan features (`business.plan.features`): the UI marks locked actions before the server refuses them.
import type { Business, PaidPeriod, PlanOffer, Price, Trial } from "./types.ts";

/** Sending and delivering Broadcasts at all (drafts and Segments can be saved on any plan). */
export const broadcastsFeature = "broadcasts";
/** Reminders are sent (their rules can be saved on any plan). */
export const remindersFeature = "reminders";
/** Referral links and referral bonuses (the settings can be saved on any plan). */
export const referralsFeature = "referrals";
/** Tier bonuses; guests see tiers (the settings can be saved on any plan). */
export const tiersFeature = "tiers";
/** Happy hour bonuses; guests see the schedule (the settings can be saved on any plan). */
export const happyHoursFeature = "happyHours";
/** The birthday bonus and greeting; guests set their birthday (the settings can be saved on any plan). */
export const birthdayFeature = "birthday";
/** Surveys: create and start them, guests answer, Survey rewards and Survey invitations (drafts can be edited on any plan). */
export const surveysFeature = "surveys";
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

/** Whole days left of an active Paid period, a started day counted as a day; `undefined` otherwise. */
export function paidDaysLeft(paidPeriod: PaidPeriod, now: number): number | undefined {
  if (paidPeriod.status !== "active" || paidPeriod.endsAt === undefined) return undefined;
  const left = Date.parse(paidPeriod.endsAt) - now;
  return left > 0 ? Math.ceil(left / dayMs) : undefined;
}

/** A price in whole rubles, e.g. «990 ₽» (amounts are kopecks). */
export function formatPrice(price: Price): string {
  return new Intl.NumberFormat("ru-RU", { style: "currency", currency: price.currency, maximumFractionDigits: 0 }).format(price.amount / 100);
}

/** How a Plan offer's period is named: the month and year offers by name, others by days. */
export function offerPeriod(offer: Pick<PlanOffer, "id" | "days">): "month" | "year" | number {
  if (offer.id === "month" || offer.id === "year") return offer.id;
  return offer.days;
}
