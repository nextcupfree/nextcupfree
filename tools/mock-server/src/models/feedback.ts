// Feedback to the Owner (docs/protocol.md «Отзывы владельцу»): the text rule.
import { invalid } from "../platform/errors.ts";

export const maxFeedbackChars = 1000;
// Control characters except CR and LF.
const control = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/;

/** The trimmed text, or undefined when empty; at most 1000 characters, line breaks only as control characters. */
export function feedbackText(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const text = raw.trim();
  if (text === "") return undefined;
  if ([...text].length > maxFeedbackChars) throw invalid("text", `text must be at most ${maxFeedbackChars} characters`);
  if (control.test(text)) throw invalid("text", "text must not contain control characters other than line breaks");
  return text;
}
