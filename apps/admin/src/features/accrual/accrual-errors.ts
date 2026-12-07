// LIMIT_EXCEEDED of `accrual.create` → a message about the exact limit (docs/protocol.md "Лимиты программы").
import { detailNumber, detailString, protocolCode } from "../../shared/error-details.ts";
import type { accrualMessages } from "./messages.ts";

type Key = keyof typeof accrualMessages.ru;
export type LimitMessage = { key: Key; params?: Record<string, number> };

export function describeAccrualLimit(error: unknown): LimitMessage | undefined {
  if (protocolCode(error) !== "LIMIT_EXCEEDED") return undefined;
  const allowed = detailNumber(error, "allowed");
  switch (detailString(error, "limit")) {
    case "maxPerOperation":
      return allowed === undefined ? undefined : { key: "limit.maxPerOperation", params: { allowed } };
    case "carryOver":
      return allowed ? { key: "limit.carryOver", params: { allowed } } : { key: "limit.carryOverFull" };
    case "cooldownMinutes": {
      const seconds = detailNumber(error, "retryAfterSeconds");
      return seconds === undefined ? { key: "limit.cooldownUnknown" } : { key: "limit.cooldown", params: { minutes: Math.max(1, Math.ceil(seconds / 60)) } };
    }
    case "maxPerDay":
      return allowed ? { key: "limit.maxPerDay", params: { allowed } } : { key: "limit.maxPerDayReached" };
    default:
      return undefined;
  }
}
