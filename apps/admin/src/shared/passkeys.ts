// Staff passkeys: sign in with a passkey, or add one to the signed-in account.
import type { Client } from "@nextcupfree/sdk";
import { credentialToJSON, toCreationOptions, toRequestOptions } from "./webauthn.ts";

type CredentialLike = Parameters<typeof credentialToJSON>[0];

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && "PublicKeyCredential" in window && typeof navigator.credentials?.get === "function";
}

/** Discoverable-credential sign-in: the browser offers the passkeys saved for this site. */
export async function signInWithPasskey(sdk: Client) {
  const { challengeId, options } = await sdk.auth.passkeyLoginOptions();
  const credential = await navigator.credentials.get({ publicKey: toRequestOptions(options) });
  if (!credential) throw new DOMException("no credential", "NotAllowedError");
  return sdk.auth.passkeyLoginVerify({ challengeId, credential: credentialToJSON(credential as unknown as CredentialLike) });
}

/** Adds a passkey to the signed-in Staff member; `name` labels the device. */
export async function addPasskey(sdk: Client, name?: string) {
  const { challengeId, options } = await sdk.auth.passkeyRegisterOptions();
  const credential = await navigator.credentials.create({ publicKey: toCreationOptions(options) });
  if (!credential) throw new DOMException("no credential", "NotAllowedError");
  return sdk.auth.passkeyRegisterVerify({
    challengeId,
    credential: credentialToJSON(credential as unknown as CredentialLike),
    ...(name ? { name } : {}),
  });
}
