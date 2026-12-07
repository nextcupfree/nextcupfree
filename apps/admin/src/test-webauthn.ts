// Test-only: a fake WebAuthn browser API (credentials.create/get and the PublicKeyCredential global).
import { vi } from "vitest";

export const credentialJson = { id: "cred", rawId: "AQ", type: "public-key", response: {}, clientExtensionResults: {} };
export const fakeCredential = { toJSON: () => credentialJson };
export const creationOptions = { challenge: "AQID", rp: { name: "n" }, user: { id: "AQ", name: "s", displayName: "s" }, pubKeyCredParams: [] };
export const requestOptions = { challenge: "AQID", allowCredentials: [] };

export function installCredentials(credential: unknown = fakeCredential) {
  vi.stubGlobal("PublicKeyCredential", function PublicKeyCredential() {});
  const create = vi.fn(async () => credential);
  const get = vi.fn(async () => credential);
  Object.defineProperty(navigator, "credentials", { value: { create, get }, configurable: true });
  return { create, get };
}

export function uninstallCredentials() {
  vi.unstubAllGlobals();
  delete (navigator as { credentials?: unknown }).credentials;
}
