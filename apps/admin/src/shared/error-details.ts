// Typed reads of `error.details` of a protocol error (e.g. LIMIT_EXCEEDED `allowed`, RATE_LIMITED `retryAfterSeconds`).
import { ProtocolError } from "@nextcupfree/sdk";

export function protocolCode(error: unknown): string | undefined {
  return error instanceof ProtocolError ? error.code : undefined;
}

export function detailNumber(error: unknown, key: string): number | undefined {
  if (!(error instanceof ProtocolError)) return undefined;
  const value = error.details[key];
  return typeof value === "number" ? value : undefined;
}

export function detailString(error: unknown, key: string): string | undefined {
  if (!(error instanceof ProtocolError)) return undefined;
  const value = error.details[key];
  return typeof value === "string" ? value : undefined;
}
