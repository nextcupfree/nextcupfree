// Mirrors apps/client/src/features/recovery/webauthn.test.ts; keep behavior in sync.
import { describe, expect, it } from "vitest";
import { base64UrlToBuffer, bufferToBase64Url, credentialToJSON, isCancelled, toCreationOptions, toRequestOptions } from "./webauthn.ts";

const noNative = {} as typeof globalThis;

describe("webauthn helpers", () => {
  it("round-trips base64url without padding", () => {
    for (const value of ["", "AQ", "AQI", "AQID", "-_-_"]) expect(bufferToBase64Url(base64UrlToBuffer(value))).toBe(value);
  });

  it("decodes creation options when the browser has no JSON parser", () => {
    const options = toCreationOptions(
      { challenge: "AQID", rp: { name: "nextcupfree", id: "localhost" }, user: { id: "BAU", name: "g", displayName: "g" }, pubKeyCredParams: [], excludeCredentials: [{ id: "Bg", type: "public-key" }] },
      noNative,
    );
    expect(new Uint8Array(options.challenge as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
    expect(new Uint8Array(options.user.id as ArrayBuffer)).toEqual(new Uint8Array([4, 5]));
    expect(new Uint8Array(options.excludeCredentials?.[0]?.id as ArrayBuffer)).toEqual(new Uint8Array([6]));
  });

  it("prefers the native parser", () => {
    const parsed = { challenge: new ArrayBuffer(1) } as PublicKeyCredentialRequestOptions;
    const scope = { PublicKeyCredential: { parseRequestOptionsFromJSON: () => parsed } } as unknown as typeof globalThis;
    expect(toRequestOptions({ challenge: "AQ" }, scope)).toBe(parsed);
  });

  it("serializes a credential without toJSON", () => {
    const bytes = (values: number[]) => new Uint8Array(values).buffer;
    const json = credentialToJSON({
      id: "cred",
      rawId: bytes([1]),
      type: "public-key",
      authenticatorAttachment: "platform",
      response: { clientDataJSON: bytes([2]), authenticatorData: bytes([3]), signature: bytes([4]), userHandle: null },
      getClientExtensionResults: () => ({}),
    });
    expect(json).toEqual({
      id: "cred",
      rawId: "AQ",
      type: "public-key",
      authenticatorAttachment: "platform",
      clientExtensionResults: {},
      response: { clientDataJSON: "Ag", authenticatorData: "Aw", signature: "BA" },
    });
  });

  it("treats a closed passkey sheet as cancellation", () => {
    expect(isCancelled(new DOMException("x", "NotAllowedError"))).toBe(true);
    expect(isCancelled(new Error("x"))).toBe(false);
  });
});
