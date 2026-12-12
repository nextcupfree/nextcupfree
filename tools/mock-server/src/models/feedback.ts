// Feedback to the Owner (docs/protocol.md «Отзывы владельцу»): the rules of texts and reasons.
import { invalid } from "../platform/errors.ts";
import type { S } from "../store/store.ts";

export type FeedbackReason = S["FeedbackReason"];

/** In the order of the protocol. */
export const feedbackReasons: readonly FeedbackReason[] = ["taste", "service", "speed", "cleanliness", "atmosphere", "price"];
/** Ratings 1–3 are low: the Owner gets an email. */
export const maxLowRating = 3;

export const maxFeedbackChars = 1000;
// Control characters except CR and LF.
const control = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/;

/** The trimmed text, or undefined when empty; at most 1000 characters, line breaks only as control characters. `field` names the error. */
export function feedbackText(raw: string | undefined, field: "text" | "note" = "text"): string | undefined {
  if (raw === undefined) return undefined;
  const text = raw.trim();
  if (text === "") return undefined;
  if ([...text].length > maxFeedbackChars) throw invalid(field, `${field} must be at most ${maxFeedbackChars} characters`);
  if (control.test(text)) throw invalid(field, `${field} must not contain control characters other than line breaks`);
  return text;
}

/** The reasons in the protocol order; an unknown or repeated one is refused as `reasons.<i>`. */
export function orderedReasons(raw: readonly string[] | undefined): FeedbackReason[] {
  const chosen = new Set<string>();
  for (const [i, reason] of (raw ?? []).entries()) {
    if (!(feedbackReasons as readonly string[]).includes(reason) || chosen.has(reason)) throw invalid(`reasons.${i}`, "reasons must be known and not repeated");
    chosen.add(reason);
  }
  return feedbackReasons.filter((r) => chosen.has(r));
}

/** The note of a `FeedbackPatch`: `null` removes it, an empty one is refused. */
export function feedbackNote(raw: string | null): string | undefined {
  if (raw === null) return undefined;
  const note = feedbackText(raw, "note");
  if (note === undefined) throw invalid("note", "note must not be empty; null removes it");
  return note;
}
