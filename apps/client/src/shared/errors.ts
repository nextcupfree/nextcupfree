// Turns any thrown value into a localized message key and handling hints.
import { ProtocolError } from "@nextcupfree/sdk";
import { errorMessageKey, type CoreMessageKey } from "@nextcupfree/ui";

export type DescribedError = {
  /** Key in `coreMessages`. */
  key: CoreMessageKey;
  /** Protocol code, `NETWORK` or `UNKNOWN`. */
  code: string;
  /** Trying again may help (network, server error, rate limit). */
  retryable: boolean;
  /** The server does not implement this feature: show it as unavailable. */
  unavailable: boolean;
};

const retryableCodes = new Set(["NETWORK", "INTERNAL", "RATE_LIMITED", "UNKNOWN"]);

export function errorCode(error: unknown): string {
  return error instanceof ProtocolError ? error.code : "UNKNOWN";
}

export function describeError(error: unknown): DescribedError {
  const code = errorCode(error);
  return {
    key: errorMessageKey(code),
    code,
    retryable: retryableCodes.has(code),
    unavailable: code === "NOT_IMPLEMENTED",
  };
}

/** True for "there is no guest on this device yet" (no cookie or an unknown one). */
export function isNoGuest(error: unknown): boolean {
  return error instanceof ProtocolError && error.code === "UNAUTHENTICATED";
}
