import { describe, expect, it } from "vitest";
import { isProtocolSupported, PROTOCOL_VERSION } from "./index.ts";

describe("isProtocolSupported", () => {
  const range = ">=0.1.0-beta.1 <0.2.0";

  it.each([
    ["0.1.0-beta.1", true],
    ["0.1.0-beta.2", true],
    ["0.1.0", true],
    ["0.1.5", true],
    ["0.1.6", true],
    ["0.1.7", true],
    ["0.2.0", false],
    ["0.1.0-alpha.1", false],
  ])("%s → %s", (version, expected) => {
    expect(isProtocolSupported(range, version)).toBe(expected);
  });

  it("asks a beta build to reload once the server supports only 0.1.0", () => {
    expect(isProtocolSupported(">=0.1.0 <0.2.0", "0.1.0-beta.1")).toBe(false);
    expect(isProtocolSupported(">=0.1.0 <0.2.0", "0.1.0")).toBe(true);
    expect(isProtocolSupported(">=0.1.0 <0.2.0", "0.1.1")).toBe(true);
    expect(isProtocolSupported(">=0.1.0 <0.2.0", "0.1.2")).toBe(true);
    expect(isProtocolSupported(">=0.1.0 <0.2.0", "0.1.6")).toBe(true);
    expect(isProtocolSupported(">=0.1.0 <0.2.0", "0.1.7")).toBe(true);
  });

  it("treats an invalid range as unsupported", () => {
    expect(isProtocolSupported("garbage")).toBe(false);
  });

  it("checks the SDK's own protocol version by default", () => {
    expect(PROTOCOL_VERSION).toBe("0.1.7");
    expect(isProtocolSupported(`>=${PROTOCOL_VERSION}`)).toBe(true);
    expect(isProtocolSupported(">=99.0.0")).toBe(false);
  });
});
