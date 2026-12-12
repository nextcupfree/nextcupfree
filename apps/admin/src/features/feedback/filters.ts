// Filters of the Feedback list, kept in the URL so that Statistics can link to a filtered list.
import type { QueryFilter } from "../../shared/types.ts";

/** `low` is 1–3 and `high` is 4–5 (docs/protocol.md «Отзывы владельцу»). */
export const ratingFilters = ["low", "high", "5", "4", "3", "2", "1"] as const;
export const statusFilters = ["unread", "open", "resolved"] as const;
export const maxLowRating = 3;

export type RatingFilter = (typeof ratingFilters)[number];
export type StatusFilter = (typeof statusFilters)[number];
export type FeedbackFilters = { rating?: RatingFilter; status?: StatusFilter; location?: string; staff?: string };

const idPattern = /^[A-Za-z0-9_-]{1,64}$/;

export function isEntityId(value: string | null): value is string {
  return value !== null && idPattern.test(value);
}

function oneOf<T extends string>(values: readonly T[], value: string | null): T | undefined {
  return values.find((v) => v === value);
}

/** Filters of the URL; unknown values are ignored. */
export function readFilters(search: URLSearchParams): FeedbackFilters {
  const rating = oneOf(ratingFilters, search.get("rating"));
  const status = oneOf(statusFilters, search.get("status"));
  const location = search.get("location");
  const staff = search.get("staff");
  return {
    ...(rating ? { rating } : {}),
    ...(status ? { status } : {}),
    ...(isEntityId(location) ? { location } : {}),
    ...(isEntityId(staff) ? { staff } : {}),
  };
}

/** The same filters as URL parameters, always in one order. */
export function filterParams({ rating, status, location, staff }: FeedbackFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (rating) params.set("rating", rating);
  if (status) params.set("status", status);
  if (location) params.set("location", location);
  if (staff) params.set("staff", staff);
  return params;
}

/** The address of the list with these filters. */
export function feedbackPath(filters: FeedbackFilters = {}): string {
  const params = filterParams(filters).toString();
  return params === "" ? "/feedback" : `/feedback?${params}`;
}

function ratingQuery(rating: RatingFilter): QueryFilter {
  if (rating === "low") return { field: "rating", op: "lte", value: maxLowRating };
  if (rating === "high") return { field: "rating", op: "gt", value: maxLowRating };
  return { field: "rating", op: "eq", value: Number(rating) };
}

function statusQuery(status: StatusFilter): QueryFilter {
  if (status === "unread") return { field: "readAt", op: "exists", value: false };
  return { field: "resolvedAt", op: "exists", value: status === "resolved" };
}

/** Filters of `GET /entities/feedback`. */
export function listFilter({ rating, status, location, staff }: FeedbackFilters): QueryFilter[] {
  return [
    ...(rating ? [ratingQuery(rating)] : []),
    ...(status ? [statusQuery(status)] : []),
    ...(location ? [{ field: "locationId", op: "eq" as const, value: location }] : []),
    ...(staff ? [{ field: "staffId", op: "eq" as const, value: staff }] : []),
  ];
}
