// Small helpers shared by the auth forms.
import { detailNumber, protocolCode } from "../../shared/error-details.ts";

/** Loose email check before sending: the server validates for real. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+$/.test(value.trim());
}

/** `retryAfterSeconds` of a RATE_LIMITED error, if any. */
export function retryAfter(error: unknown): number | undefined {
  return protocolCode(error) === "RATE_LIMITED" ? detailNumber(error, "retryAfterSeconds") : undefined;
}
