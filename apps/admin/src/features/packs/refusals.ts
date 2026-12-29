// Refusals of the pack commands (docs/protocol.md «Абонементы») → texts for staff.
import { detailNumber, detailString, protocolCode } from "../../shared/error-details.ts";

const reasons = ["inactive", "changed", "tooMany", "closed", "noScan", "notLast", "tooLate"] as const;
type Reason = (typeof reasons)[number];

export type PackRefusal = { key: `refuse.${Reason | "left"}`; params?: Record<string, number> };

/** `undefined` for any other error: `ErrorNotice` shows it. */
export function packRefusal(error: unknown): PackRefusal | undefined {
  if (protocolCode(error) === "INSUFFICIENT_BALANCE") return { key: "refuse.left", params: { left: detailNumber(error, "balance") ?? 0 } };
  if (protocolCode(error) !== "VALIDATION_FAILED") return undefined;
  const reason = reasons.find((r) => r === detailString(error, "reason"));
  return reason && { key: `refuse.${reason}` };
}
