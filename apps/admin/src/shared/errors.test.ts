// Mirrors apps/client/src/shared/errors.test.ts; keep behavior in sync.
import { ProtocolError } from "@nextcupfree/sdk";
import { describe, expect, it } from "vitest";
import { describeError } from "./errors.ts";

function protocolError(code: string, status = 400) {
  return new ProtocolError(code as never, status, code);
}

describe("describeError", () => {
  it.each([
    ["NOT_FOUND", "error.NOT_FOUND", false, false],
    ["NETWORK", "error.NETWORK", true, false],
    ["INTERNAL", "error.INTERNAL", true, false],
    ["RATE_LIMITED", "error.RATE_LIMITED", true, false],
    ["NOT_IMPLEMENTED", "error.NOT_IMPLEMENTED", false, true],
    ["SOMETHING_NEW", "error.UNKNOWN", false, false],
  ])("%s", (code, key, retryable, unavailable) => {
    expect(describeError(protocolError(code))).toEqual({ key, code, retryable, unavailable });
  });

  it("treats non-protocol errors as unknown and retryable", () => {
    expect(describeError(new TypeError("boom"))).toMatchObject({ key: "error.UNKNOWN", retryable: true });
  });
});
