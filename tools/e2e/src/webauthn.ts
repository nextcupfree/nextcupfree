// A passkey without a phone: Chromium's virtual authenticator (CDP WebAuthn domain), with
// resident keys and user verification, so the apps' real navigator.credentials calls succeed.
import type { CDPSession, Page } from "@playwright/test";

export type VirtualAuthenticator = {
  cdp: CDPSession;
  authenticatorId: string;
};

/** Turns on a platform authenticator (fingerprint/face/PIN stand-in) for `page`. */
export async function addPasskeyDevice(page: Page): Promise<VirtualAuthenticator> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
}

/** The passkeys saved on the device so far. */
export async function passkeysOf(device: VirtualAuthenticator) {
  const { credentials } = await device.cdp.send("WebAuthn.getCredentials", { authenticatorId: device.authenticatorId });
  return credentials;
}

/** Copies the passkeys of `from` onto `to`, like a passkey synced to a new phone. */
export async function copyPasskeys(from: VirtualAuthenticator, to: VirtualAuthenticator): Promise<number> {
  const credentials = await passkeysOf(from);
  for (const credential of credentials) await to.cdp.send("WebAuthn.addCredential", { authenticatorId: to.authenticatorId, credential });
  return credentials.length;
}
