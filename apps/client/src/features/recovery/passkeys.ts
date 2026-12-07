// Passkey flows of guest recovery: link a passkey on this device, or recover on a new one.
import type { Client } from "@nextcupfree/sdk";
import { credentialToJSON, toCreationOptions, toRequestOptions } from "./webauthn.ts";

type CredentialLike = Parameters<typeof credentialToJSON>[0];

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && "PublicKeyCredential" in window && typeof navigator.credentials?.create === "function";
}

export async function registerPasskey(sdk: Client) {
  const { challengeId, options } = await sdk.guest.recovery.passkeyRegisterOptions();
  const credential = await navigator.credentials.create({ publicKey: toCreationOptions(options) });
  if (!credential) throw new DOMException("no credential", "NotAllowedError");
  return sdk.guest.recovery.passkeyRegisterVerify({ challengeId, credential: credentialToJSON(credential as unknown as CredentialLike) });
}

export async function recoverWithPasskey(sdk: Client) {
  const { challengeId, options } = await sdk.guest.recovery.passkeyLoginOptions();
  const credential = await navigator.credentials.get({ publicKey: toRequestOptions(options) });
  if (!credential) throw new DOMException("no credential", "NotAllowedError");
  return sdk.guest.recovery.passkeyLoginVerify({ challengeId, credential: credentialToJSON(credential as unknown as CredentialLike) });
}
